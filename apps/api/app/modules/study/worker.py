"""DB-backed generation worker with real DeepSeek + Recraft steps.

Paid generation must be enabled before jobs run. When disabled, queued jobs fail
with a clear error (no silent success placeholders).

Run: python -m app.modules.study.worker
"""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select

from app.core.config import settings
from app.db.session import AsyncSessionLocal
from app.models.study import (
    StudyActivity,
    StudyCurriculumEntry,
    StudyGenerationJob,
    StudyGenerationJobStep,
    StudyLesson,
    StudyLessonVersion,
    StudyMediaAsset,
    StudyProviderUsage,
)
from app.modules.study import providers as provider_clients
from app.modules.study.duplicates import find_duplicates, index_content
from app.modules.study.generation import (
    LessonActivities,
    LessonContent,
    LessonPlan,
    WizardPayload,
    activities_system_prompt,
    content_system_prompt,
    dumps,
    estimate_chat_cost_usd,
    estimate_image_cost_usd,
    image_root,
    map_activity_to_h5p,
    new_image_filename,
    parse_json_model,
    plan_system_prompt,
    public_image_url,
    slugify,
)

log = logging.getLogger("study.worker")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _parse_wizard(payload: dict[str, Any]) -> WizardPayload:
    try:
        return WizardPayload.model_validate(payload or {})
    except Exception as e:
        raise RuntimeError(f"Invalid wizard payload: {e}") from e


async def _spent_usd(db) -> Decimal:
    total = (
        await db.execute(select(func.coalesce(func.sum(StudyProviderUsage.cost_usd), 0)))
    ).scalar() or 0
    return Decimal(str(total))


async def _assert_budget(db, extra: Decimal) -> None:
    budget = Decimal(str(settings.study_generation_budget_usd or 0))
    if budget <= 0:
        raise RuntimeError("Generation budget is $0 — set STUDY_GENERATION_BUDGET_USD before paid runs")
    spent = await _spent_usd(db)
    if spent + extra > budget:
        raise RuntimeError(
            f"Budget exceeded: spent=${spent} + next≈${extra} > budget=${budget}"
        )


async def _record_usage(
    db,
    *,
    provider: str,
    operation: str,
    model: str | None,
    tokens_in: int = 0,
    tokens_out: int = 0,
    images: int = 0,
    cost_usd: Decimal,
    job_id: int | None,
    user_id: int | None,
    meta: dict[str, Any] | None = None,
) -> None:
    db.add(
        StudyProviderUsage(
            provider=provider,
            operation=operation,
            model=model,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            images=images,
            cost_usd=cost_usd,
            job_id=job_id,
            created_by_user_id=user_id,
            meta_json=dumps(meta or {}),
        )
    )
    await db.flush()


async def _retry_call(fn, *, retries: int, label: str):
    last: Exception | None = None
    attempts = max(1, retries + 1)
    for i in range(attempts):
        try:
            return await fn()
        except Exception as e:
            last = e
            log.warning("%s attempt %s failed: %s", label, i + 1, e)
            if i + 1 < attempts:
                await asyncio.sleep(min(2 ** i, 8))
    assert last is not None
    raise last


async def _deepseek_json(db, *, system: str, user: str, job_id: int, user_id: int | None, op: str) -> dict[str, Any]:
    await _assert_budget(db, estimate_chat_cost_usd(tokens_in=1500, tokens_out=1500))

    async def _call():
        return await provider_clients.deepseek_chat_json(system=system, user=user)

    result = await _retry_call(_call, retries=settings.study_deepseek_max_retries, label=f"deepseek:{op}")
    usage = result.get("usage") or {}
    tin = int(usage.get("prompt_tokens") or usage.get("input_tokens") or 0)
    tout = int(usage.get("completion_tokens") or usage.get("output_tokens") or 0)
    cost = estimate_chat_cost_usd(tokens_in=tin or 500, tokens_out=tout or 500)
    await _assert_budget(db, Decimal("0"))
    await _record_usage(
        db,
        provider="deepseek",
        operation=op,
        model=result.get("model") or settings.study_deepseek_model,
        tokens_in=tin,
        tokens_out=tout,
        cost_usd=cost,
        job_id=job_id,
        user_id=user_id,
        meta={"usage": usage},
    )
    return result


async def _study_image(
    db,
    *,
    prompt: str,
    job_id: int,
    user_id: int | None,
    random_seed: int | None = None,
) -> StudyMediaAsset:
    await _assert_budget(db, estimate_image_cost_usd(1))

    async def _call():
        # Grok preferred; Recraft only when STUDY_IMAGE_PROVIDER=recraft
        return await provider_clients.generate_study_image(prompt=prompt)

    provider_label = provider_clients.active_image_provider()
    data = await _retry_call(
        _call,
        retries=settings.study_deepseek_max_retries,
        label=f"{provider_label}:image",
    )
    raw = await provider_clients.extract_image_bytes(data)
    ext = ".png"
    fname = new_image_filename(ext)
    dest = image_root() / fname
    dest.write_bytes(raw)
    public = public_image_url(fname)
    cost = estimate_image_cost_usd(1)
    model = data.get("_model") or (
        settings.study_xai_image_model if provider_label == "grok" else settings.study_recraft_model
    )
    await _record_usage(
        db,
        provider=provider_label,
        operation="images.generations",
        model=str(model),
        images=1,
        cost_usd=cost,
        job_id=job_id,
        user_id=user_id,
        meta={"prompt": prompt[:300], "bytes": len(raw), "random_seed": random_seed},
    )
    asset = StudyMediaAsset(
        kind="image",
        title=prompt[:120],
        prompt=prompt,
        file_path=str(dest),
        public_url=public,
        mime_type="image/png",
        provider=provider_label,
        created_by_user_id=user_id,
    )
    db.add(asset)
    await db.flush()
    return asset


async def _load_context(db, job: StudyGenerationJob) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    if job.payload_json:
        try:
            payload = json.loads(job.payload_json)
        except json.JSONDecodeError:
            payload = {"raw": job.payload_json}
    curriculum = None
    if job.curriculum_entry_id:
        curriculum = await db.get(StudyCurriculumEntry, job.curriculum_entry_id)
    wizard = _parse_wizard(payload)
    return {"payload": payload, "curriculum": curriculum, "wizard": wizard}


def _rebuild_accumulated(steps: list[StudyGenerationJobStep]) -> dict[str, Any]:
    acc: dict[str, Any] = {}
    for step in steps:
        if step.status != "completed" or not step.result_json:
            continue
        try:
            data = json.loads(step.result_json)
        except json.JSONDecodeError:
            continue
        if isinstance(data, dict):
            acc.update(data)
    return acc


async def _load_character_profiles(db, wizard: WizardPayload) -> list[dict[str, Any]]:
    from app.models.study import StudyCharacter, StudyEducationalAsset

    if wizard.character_mode == "none":
        return []
    stmt = select(StudyCharacter).where(StudyCharacter.status == "approved")
    if wizard.character_mode == "specific" and wizard.character_ids:
        stmt = stmt.where(StudyCharacter.id.in_(wizard.character_ids))
    rows = (await db.execute(stmt.order_by(StudyCharacter.age).limit(6))).scalars().all()
    out = []
    for ch in rows:
        master = await db.get(StudyEducationalAsset, ch.master_asset_id) if ch.master_asset_id else None
        out.append(
            {
                "character_id": ch.id,
                "character_uid": ch.character_uid,
                "name_ar": ch.name_ar,
                "age": ch.age,
                "description_ar": ch.description_ar,
                "personality_ar": ch.personality_ar,
                "clothing_ar": ch.clothing_ar,
                "master_url": master.public_url if master else None,
            }
        )
    return out


async def _step_plan(db, job: StudyGenerationJob, ctx: dict[str, Any]) -> dict[str, Any]:
    cur: StudyCurriculumEntry | None = ctx.get("curriculum")
    payload = ctx.get("payload") or {}
    wizard: WizardPayload = ctx["wizard"]
    characters = await _load_character_profiles(db, wizard)
    ctx["approved_characters"] = characters
    user_msg = {
        "age_band": (cur.age_band if cur else payload.get("age_band")) or "7-9",
        "category": (cur.category if cur else payload.get("category")) or "القصص وفهم المقروء",
        "title": (cur.title if cur else payload.get("title")) or "درس عربي",
        "objectives": (cur.objectives if cur else payload.get("objectives")) or "",
        "topic": (cur.topic if cur else payload.get("topic")) or "",
        "content_type": wizard.content_type,
        "page_count": wizard.page_count,
        "difficulty": wizard.difficulty,
        "diacritics": wizard.diacritics,
        "instructions": wizard.instructions,
        "images_enabled": wizard.images_enabled,
        "image_count": wizard.image_count if wizard.images_enabled else 0,
        "illustration_style": wizard.illustration_style,
        "character_mode": wizard.character_mode,
        "approved_characters": characters,
        "character_rules": (
            "Reuse ONLY these approved Madrasti characters by character_id/name_ar. "
            "Do not invent new child characters. Reference character_id in page notes when a character appears. "
            "Do not invent asset IDs."
            if characters
            else "No fixed characters selected for this job."
        ),
        "near_duplicates_to_avoid": payload.get("near_duplicates") or [],
    }
    seed = f"{user_msg['title']}\n{user_msg['objectives']}\n{wizard.instructions}"
    dups = await find_duplicates(db, text=seed, source_type="lesson")
    user_msg["near_duplicates_to_avoid"] = [
        {"text": d["text"], "similarity": d["similarity"]} for d in dups[:5]
    ]
    result = await _deepseek_json(
        db,
        system=plan_system_prompt(wizard),
        user=dumps(user_msg),
        job_id=job.id,
        user_id=job.created_by_user_id,
        op="lesson.plan",
    )
    plan = parse_json_model(LessonPlan, result["content"])
    return {"plan": plan.model_dump(), "duplicate_precheck": user_msg["near_duplicates_to_avoid"]}


async def _step_content(db, job: StudyGenerationJob, ctx: dict[str, Any], prev: dict[str, Any]) -> dict[str, Any]:
    wizard: WizardPayload = ctx["wizard"]
    plan = prev.get("plan") or {}
    result = await _deepseek_json(
        db,
        system=content_system_prompt(wizard),
        user=dumps(
            {
                "plan": plan,
                "duplicate_precheck": prev.get("duplicate_precheck"),
                "instructions": wizard.instructions,
                "page_count": wizard.page_count,
            }
        ),
        job_id=job.id,
        user_id=job.created_by_user_id,
        op="lesson.content",
    )
    content = parse_json_model(LessonContent, result["content"])
    return {"content": content.model_dump()}


async def _step_activities(db, job: StudyGenerationJob, ctx: dict[str, Any], prev: dict[str, Any]) -> dict[str, Any]:
    wizard: WizardPayload = ctx["wizard"]
    if not wizard.activities_enabled or wizard.activity_count <= 0:
        return {"activities": {"activities": []}, "skipped": "activities disabled"}

    result = await _deepseek_json(
        db,
        system=activities_system_prompt(wizard),
        user=dumps(
            {
                "content": prev.get("content"),
                "plan": prev.get("plan"),
                "preferred_activity_type": wizard.activity_type,
                "activity_count": wizard.activity_count,
                "question_count": wizard.question_count,
            }
        ),
        job_id=job.id,
        user_id=job.created_by_user_id,
        op="lesson.activities",
    )
    acts = parse_json_model(LessonActivities, result["content"])
    # Normalize engines + H5P paths against preferred type / map
    normalized = []
    for a in acts.activities[: wizard.activity_count]:
        data = a.model_dump()
        atype = data.get("activity_type") or wizard.activity_type
        if wizard.activity_type != "custom" and atype == "custom":
            atype = wizard.activity_type
            data["activity_type"] = atype
        h5p = map_activity_to_h5p(str(atype))
        if h5p:
            data["engine"] = "h5p"
            data["h5p_package_path"] = h5p
        else:
            data["engine"] = data.get("engine") or "custom"
            data["h5p_package_path"] = None
        normalized.append(data)
    return {"activities": {"activities": normalized}}


async def _step_images(db, job: StudyGenerationJob, ctx: dict[str, Any], prev: dict[str, Any]) -> dict[str, Any]:
    wizard: WizardPayload = ctx["wizard"]
    if not wizard.images_enabled or wizard.image_count <= 0:
        return {"images": [], "skipped": "images disabled"}
    provider = provider_clients.active_image_provider()
    if provider == "grok" and not provider_clients.xai_api_key():
        raise RuntimeError("xAI / Grok API key missing — cannot generate illustrations")
    if provider == "recraft" and not settings.study_recraft_api_key:
        raise RuntimeError("Recraft API key missing — cannot generate illustrations")

    cur: StudyCurriculumEntry | None = ctx.get("curriculum")
    title = (prev.get("content") or {}).get("title") or (cur.title if cur else "درس عربي")
    prompts = list((prev.get("plan") or {}).get("image_prompts") or [])
    prompts = [str(p).strip() for p in prompts if str(p).strip()]
    dress_code = (
        "Muslim Arab children only. Girls must wear modest colourful hijab covering all hair. "
        "No earrings, no jewelry, no makeup. Modest colourful everyday clothing. "
        "Do not invent Western/non-hijabi girl characters."
    )
    while len(prompts) < wizard.image_count:
        i = len(prompts) + 1
        prompts.append(
            f"{wizard.illustration_style}. مشهد {i} لدرس «{title}» "
            f"للفئة {(cur.age_band if cur else '7-9')}. "
            f"اتساق الشخصيات={wizard.character_consistency}."
        )
    prompts = prompts[: wizard.image_count]
    prompts = [f"{p}. {dress_code}" for p in prompts]
    chars = ctx.get("approved_characters") or []
    if chars:
        desc = "; ".join(
            f"{c.get('name_ar')} (id={c.get('character_id')}, age={c.get('age')}): {c.get('description_ar')}"
            for c in chars[:4]
        )
        prompts = [
            f"{p}. Include approved Madrasti characters only: {desc}. Keep each character's face, hair/hijab and clothing consistent."
            for p in prompts
        ]
    seed_base = int(chars[0]["character_id"]) * 10007 if chars and chars[0].get("character_id") else job.id * 1009
    seed = seed_base % 2_147_483_647 if wizard.character_consistency else None
    assets = []
    for prompt in prompts:
        asset = await _study_image(
            db,
            prompt=str(prompt),
            job_id=job.id,
            user_id=job.created_by_user_id,
            random_seed=seed,
        )
        assets.append({"id": asset.id, "url": asset.public_url, "prompt": prompt, "provider": provider})
    return {"images": assets}


async def _step_validate_and_persist(db, job: StudyGenerationJob, ctx: dict[str, Any], prev: dict[str, Any]) -> dict[str, Any]:
    wizard: WizardPayload = ctx["wizard"]
    content = parse_json_model(LessonContent, prev.get("content") or {})
    acts_raw = prev.get("activities") or {"activities": []}
    if isinstance(acts_raw, dict) and "activities" in acts_raw:
        acts = parse_json_model(LessonActivities, acts_raw)
    else:
        acts = parse_json_model(LessonActivities, {"activities": acts_raw if isinstance(acts_raw, list) else []})
    plan = prev.get("plan") or {}
    images = prev.get("images") or []

    blob = content.title + "\n" + "\n".join(p.text for p in content.pages)
    dups = await find_duplicates(db, text=blob, source_type="lesson")
    intentional = bool(wizard.allow_duplicate or (ctx.get("payload") or {}).get("allow_duplicate"))
    if dups and dups[0].get("similarity", 0) >= float(settings.study_duplicate_similarity_threshold) and not intentional:
        raise RuntimeError(
            f"Duplicate content detected (similarity={dups[0]['similarity']}). "
            "Pass payload.allow_duplicate=true to force."
        )

    cur: StudyCurriculumEntry | None = ctx.get("curriculum")
    age = (cur.age_band if cur else None) or (ctx.get("payload") or {}).get("age_band") or "7-9"
    category = (cur.category if cur else None) or (ctx.get("payload") or {}).get("category") or "القصص وفهم المقروء"
    
    # Content Quality gate
    from app.modules.study.content_pipeline import gate_generated_content
    gate_result = gate_generated_content(
        title=content.title,
        pages=[p.model_dump() for p in content.pages],
        objectives=content.objectives,
        category=category,
        activities=[a.model_dump() for a in acts.activities],
        allow_duplicate=intentional,
    )
    if not gate_result.get("ok"):
        errors = gate_result.get("errors") or []
        raise RuntimeError(f"Generated content blocked by quality gate: {'; '.join(errors[:5])}")
    
    cover = images[0]["url"] if images else None

    lesson = None
    if job.lesson_id:
        lesson = await db.get(StudyLesson, job.lesson_id)
    if not lesson:
        base_slug = slugify(content.title)
        slug = base_slug
        n = 1
        while (
            await db.execute(select(StudyLesson).where(StudyLesson.slug == slug))
        ).scalar_one_or_none():
            n += 1
            slug = f"{base_slug}-{n}"
        lesson = StudyLesson(
            curriculum_entry_id=job.curriculum_entry_id,
            slug=slug,
            title=content.title,
            age_band=str(age),
            category=str(category),
            status="draft",
            current_version=1,
            cover_url=cover,
            created_by_user_id=job.created_by_user_id,
        )
        db.add(lesson)
        await db.flush()
    else:
        lesson.title = content.title
        lesson.cover_url = cover or lesson.cover_url
        lesson.current_version = int(lesson.current_version or 1) + 1
        lesson.status = "draft"

    # Create activities first so flow can reference real IDs
    existing = (
        await db.execute(
            select(StudyActivity).where(
                StudyActivity.lesson_id == lesson.id,
                StudyActivity.lesson_version == lesson.current_version,
            )
        )
    ).scalars().all()
    for row in existing:
        await db.delete(row)

    created_acts = []
    act_rows = []
    for i, a in enumerate(acts.activities):
        atype = a.activity_type or wizard.activity_type
        h5p = a.h5p_package_path or map_activity_to_h5p(str(atype))
        engine = a.engine or ("h5p" if h5p else "custom")
        row = StudyActivity(
            lesson_id=lesson.id,
            lesson_version=lesson.current_version,
            activity_type=atype,
            title=a.title,
            engine=engine,
            payload_json=dumps(a.payload),
            h5p_package_path=h5p,
            max_score=a.max_score,
            sequence=i,
            depends_on_lesson=True,
            standalone_available=False,
        )
        db.add(row)
        await db.flush()
        act_rows.append(row)
        created_acts.append({"id": row.id, "engine": engine, "h5p_package_path": h5p})

    from app.modules.study.lesson_flow import build_default_flow

    pages_dump = [p.model_dump() for p in content.pages]
    flow = build_default_flow(pages=pages_dump, activities=act_rows, has_cover=bool(cover))
    version = StudyLessonVersion(
        lesson_id=lesson.id,
        version=lesson.current_version,
        status="draft",
        content_json=dumps(
            {
                "pages": pages_dump,
                "schemaVersion": "madrasti-study-1",
                "plan": plan,
                "images": images,
                "wizard": wizard.model_dump(),
                "flow": flow,
            }
        ),
        objectives=content.objectives or "\n".join(plan.get("objectives") or []),
        change_note="AI generation wizard",
        created_by_user_id=job.created_by_user_id,
    )
    db.add(version)
    await db.flush()

    await index_content(
        db,
        source_type="lesson",
        source_id=str(lesson.id),
        field_name="body",
        text=blob,
    )
    job.lesson_id = lesson.id
    return {
        "lesson_id": lesson.id,
        "version": lesson.current_version,
        "activity_ids": created_acts,
        "duplicate_postcheck": dups[:5],
        "images": images,
        "status": "draft",
    }


async def process_one(job: StudyGenerationJob) -> None:
    async with AsyncSessionLocal() as db:
        row = await db.get(StudyGenerationJob, job.id)
        if not row or row.status not in ("queued", "running"):
            return
        if not settings.study_paid_generation_enabled:
            row.status = "failed"
            row.error_message = "Paid generation disabled"
            row.finished_at = _now()
            await db.commit()
            return
        if not settings.study_deepseek_api_key:
            row.status = "failed"
            row.error_message = "DeepSeek API key missing"
            row.finished_at = _now()
            await db.commit()
            return

        try:
            ctx = await _load_context(db, row)
        except Exception as e:
            row.status = "failed"
            row.error_message = str(e)[:2000]
            row.finished_at = _now()
            await db.commit()
            return

        wizard: WizardPayload = ctx["wizard"]
        if not wizard.budget_approved:
            row.status = "failed"
            row.error_message = "Budget approval required (payload.budget_approved=true)"
            row.finished_at = _now()
            await db.commit()
            return

        row.status = "running"
        row.started_at = row.started_at or _now()
        row.error_message = None
        await db.commit()

        steps = (
            await db.execute(
                select(StudyGenerationJobStep)
                .where(StudyGenerationJobStep.job_id == row.id)
                .order_by(StudyGenerationJobStep.id)
            )
        ).scalars().all()
        if not steps:
            for key in ("plan", "content", "activities", "images", "validate"):
                db.add(StudyGenerationJobStep(job_id=row.id, step_key=key, status="queued"))
            await db.commit()
            steps = (
                await db.execute(
                    select(StudyGenerationJobStep)
                    .where(StudyGenerationJobStep.job_id == row.id)
                    .order_by(StudyGenerationJobStep.id)
                )
            ).scalars().all()

        accumulated = _rebuild_accumulated(list(steps))
        total = max(len(steps), 1)

        try:
            for i, step in enumerate(steps):
                fresh = await db.get(StudyGenerationJob, row.id)
                if not fresh or fresh.status in ("paused", "cancelled"):
                    return
                if step.status == "completed" and step.result_json:
                    continue

                step.status = "running"
                step.attempt += 1
                step.log_text = None
                await db.commit()

                if step.step_key == "plan":
                    out = await _step_plan(db, fresh, ctx)
                elif step.step_key == "content":
                    out = await _step_content(db, fresh, ctx, accumulated)
                elif step.step_key == "activities":
                    out = await _step_activities(db, fresh, ctx, accumulated)
                elif step.step_key == "images":
                    out = await _step_images(db, fresh, ctx, accumulated)
                elif step.step_key == "validate":
                    out = await _step_validate_and_persist(db, fresh, ctx, accumulated)
                else:
                    raise RuntimeError(f"Unknown step {step.step_key}")

                accumulated.update(out)
                step.status = "completed"
                step.log_text = f"Completed {step.step_key}"
                step.result_json = dumps(out)[:20000]
                fresh.progress_pct = int(((i + 1) / total) * 100)
                if out.get("lesson_id"):
                    fresh.lesson_id = out["lesson_id"]
                await db.commit()

            fresh = await db.get(StudyGenerationJob, row.id)
            if fresh and fresh.status == "running":
                fresh.status = "completed"
                fresh.progress_pct = 100
                fresh.result_json = dumps(accumulated)[:50000]
                fresh.finished_at = _now()
                if accumulated.get("lesson_id"):
                    fresh.lesson_id = accumulated["lesson_id"]
                await db.commit()
        except Exception as e:
            log.exception("Job %s failed", row.id)
            fresh = await db.get(StudyGenerationJob, row.id)
            if fresh:
                fresh.status = "failed"
                fresh.error_message = str(e)[:2000]
                fresh.finished_at = _now()
                fresh.result_json = dumps(accumulated)[:50000]
            for step in steps:
                if step.status == "running":
                    step.status = "failed"
                    step.log_text = str(e)[:2000]
            await db.commit()


async def loop(poll_seconds: float = 3.0) -> None:
    log.info(
        "Study worker started (paid=%s budget=%s)",
        settings.study_paid_generation_enabled,
        settings.study_generation_budget_usd,
    )
    while True:
        try:
            async with AsyncSessionLocal() as db:
                job = (
                    await db.execute(
                        select(StudyGenerationJob)
                        .where(StudyGenerationJob.status == "queued")
                        .order_by(StudyGenerationJob.id)
                        .limit(1)
                    )
                ).scalar_one_or_none()
            if job:
                await process_one(job)
            else:
                await asyncio.sleep(poll_seconds)
        except Exception:
            log.exception("Worker loop error")
            await asyncio.sleep(poll_seconds)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    asyncio.run(loop())


if __name__ == "__main__":
    main()
