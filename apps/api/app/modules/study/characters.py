"""Fixed Arabic educational characters — الشخصيات الثابتة."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.deps import get_db
from app.models import User
from app.models.study import StudyCharacter, StudyEducationalAsset, StudyProviderUsage
from app.modules.study.access import require_study_admin, require_study_access, paid_generation_on
from app.modules.study.asset_library import persist_asset_bytes
from app.modules.study.generation import estimate_image_cost_usd
from app.modules.study import providers as provider_clients

# Muslim kids cast only — girls wear hijab; no earrings/jewelry.
CHARACTER_SEED: list[dict[str, Any]] = [
    {
        "character_uid": "char_omar",
        "name_ar": "عمر",
        "age": 6,
        "description_ar": "ولد مسلم عربي في السادسة، فضولي ومبتسم ويحب المغامرة.",
        "personality_ar": "فضولي، مرح، مغامر",
        "facial_features_ar": "ملامح عربية طبيعية، عينان واسعتان ودودتان، ابتسامة خفيفة، بدون حلق أو إكسسوارات",
        "hairstyle_ar": "شعر أسود قصير مرتب بدون تغطية",
        "clothing_ar": "ملابس أطفال عصرية محتشمة ملونة (قميص وبنطال)، مناسبة للمدرسة واللعب",
        "colour_palette": ["#2E86AB", "#F6C85F", "#F18F01", "#FFFFFF"],
    },
    {
        "character_uid": "char_noor",
        "name_ar": "نور",
        "age": 6,
        "description_ar": "بنت مسلمة عربية في السادسة ترتدي حجاباً بسيطاً، مبدعة وودودة ومتحمسة.",
        "personality_ar": "مبدعة، ودودة، متحمسة",
        "facial_features_ar": "ملامح عربية طبيعية، بشرة دافئة، تعبير ودود، بدون حلق أو مكياج أو إكسسوارات",
        "hairstyle_ar": "حجاب طفولي بسيط يغطي الشعر بالكامل بلون هادئ",
        "clothing_ar": "حجاب محتشم مع بلوزة طويلة وبنطال أو تنورة طويلة مريحة ملونة",
        "colour_palette": ["#2A9D8F", "#F4A261", "#E9C46A", "#FFFFFF"],
    },
    {
        "character_uid": "char_adam",
        "name_ar": "آدم",
        "age": 9,
        "description_ar": "ولد مسلم عربي في التاسعة، ذكي ونشيط ويهتم بالعلوم.",
        "personality_ar": "ذكي، نشيط، محب للعلوم",
        "facial_features_ar": "ملامح عربية طبيعية، نظرة فضولية واثقة، بدون حلق أو إكسسوارات",
        "hairstyle_ar": "شعر أسود قصير حديث",
        "clothing_ar": "ملابس مدرسية عصرية محتشمة مريحة مع لمسات ملونة",
        "colour_palette": ["#264653", "#2A9D8F", "#E9C46A", "#FFFFFF"],
    },
    {
        "character_uid": "char_maryam",
        "name_ar": "مريم",
        "age": 9,
        "description_ar": "بنت مسلمة عربية في التاسعة ترتدي حجاباً أنيقاً، واثقة وودودة وتحب القراءة.",
        "personality_ar": "واثقة، ودودة، محبة للقراءة",
        "facial_features_ar": "ملامح عربية طبيعية، تعبير هادئ وودود، بدون حلق أو مكياج أو إكسسوارات",
        "hairstyle_ar": "حجاب مدرسي أنيق يغطي الشعر بالكامل",
        "clothing_ar": "حجاب مع بلوزة طويلة محتشمة وبنطال أو تنورة طويلة مناسبة للمدرسة",
        "colour_palette": ["#3A86FF", "#8338EC", "#FF006E", "#FFFFFF"],
    },
]

REMOVED_CHARACTER_UIDS = ("char_layan", "char_yusuf", "char_salma")

POSES = [
    "standing",
    "sitting",
    "walking",
    "running",
    "pointing",
    "waving",
    "reading",
    "writing",
]
EXPRESSIONS = [
    "happy",
    "sad",
    "thinking",
    "surprised",
    "confused",
    "encouraging",
    "celebrating",
]

POSE_AR = {
    "standing": "وقوف",
    "sitting": "جلوس",
    "walking": "مشي",
    "running": "جري",
    "pointing": "إشارة",
    "waving": "تلويح",
    "reading": "قراءة",
    "writing": "كتابة",
    "front": "أمامي",
    "side": "جانبي",
    "back": "خلفي",
    "closeup": "وجه مقرب",
}
EXPR_AR = {
    "happy": "سعيد",
    "sad": "حزين",
    "thinking": "يفكر",
    "surprised": "متفاجئ",
    "confused": "مرتبك",
    "encouraging": "مشجّع",
    "celebrating": "يحتفل",
    "neutral": "محايد",
}

STYLE_BASE = (
    "Premium children's storybook illustration, clean transparent background, "
    "consistent character design sheet quality, soft lighting, high detail face and clothing, "
    "Muslim Arab children, girls always wear a modest hijab covering hair, "
    "no earrings, no jewelry, no makeup, no bare midriff, "
    "no text, no watermark, educational Arabic children's book style"
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _master_prompt(seed: dict[str, Any], view: str = "front") -> str:
    view_line = {
        "front": "full-body front view standing",
        "side": "full-body side profile view standing",
        "back": "full-body back view standing",
        "closeup": "facial close-up portrait shoulders-up",
    }.get(view, "full-body front view standing")
    return (
        f"{STYLE_BASE}. Character name {seed['name_ar']}, Arab child approximately {seed['age']} years old. "
        f"{seed['description_ar']}. Personality: {seed['personality_ar']}. "
        f"Facial features: {seed['facial_features_ar']}. Hairstyle: {seed['hairstyle_ar']}. "
        f"Clothing: {seed['clothing_ar']}. "
        f"Pose: {view_line}. Natural diverse Arab Muslim features, avoid stereotypes. "
        f"If the character is a girl: modest colourful hijab must cover all hair. "
        f"No earrings, no necklaces, no jewelry. "
        f"Everyday modest colourful children's clothing. "
        f"Single character only, isolated on transparent/white clean background."
    )


def _pose_prompt(ch: StudyCharacter, pose: str, expression: str) -> str:
    return (
        f"{STYLE_BASE}. Reuse exact same character identity: {ch.name_ar}, age {ch.age}. "
        f"{ch.description_ar}. Features: {ch.facial_features_ar}. Hair: {ch.hairstyle_ar}. "
        f"Clothes: {ch.clothing_ar}. Expression: {EXPR_AR.get(expression, expression)}. "
        f"Pose: {POSE_AR.get(pose, pose)}. Same face, hair, clothing colours as approved master. "
        f"Single character, transparent/clean background, no new characters."
    )


def _character_out(ch: StudyCharacter, assets: list[StudyEducationalAsset] | None = None) -> dict:
    palette = []
    try:
        palette = json.loads(ch.colour_palette_json or "[]")
    except json.JSONDecodeError:
        palette = []
    return {
        "id": ch.id,
        "character_uid": ch.character_uid,
        "name_ar": ch.name_ar,
        "age": ch.age,
        "description_ar": ch.description_ar,
        "personality_ar": ch.personality_ar,
        "facial_features_ar": ch.facial_features_ar,
        "hairstyle_ar": ch.hairstyle_ar,
        "clothing_ar": ch.clothing_ar,
        "colour_palette": palette,
        "master_asset_id": ch.master_asset_id,
        "generation_prompt": ch.generation_prompt,
        "provider": ch.provider,
        "model": ch.model,
        "status": ch.status,
        "version": ch.version,
        "seed": ch.seed,
        "total_generation_cost_usd": float(ch.total_generation_cost_usd or 0),
        "approved_at": ch.approved_at.isoformat() if ch.approved_at else None,
        "master_url": next(
            (a.public_url for a in (assets or []) if a.id == ch.master_asset_id),
            (assets[-1].public_url if assets else None),
        ),
        "assets": [
            {
                "id": a.id,
                "public_url": a.public_url,
                "pose": a.pose,
                "expression": a.expression,
                "name_ar": a.name_ar,
            }
            for a in (assets or [])
        ],
    }


class CharacterGenerateIn(BaseModel):
    budget_approved: bool = False
    character_uids: list[str] | None = None  # default all six
    views: list[str] = Field(default_factory=lambda: ["front"])


class CharacterPoseGenerateIn(BaseModel):
    budget_approved: bool = False
    poses: list[str] = Field(default_factory=lambda: ["standing"])
    expressions: list[str] = Field(default_factory=lambda: ["happy"])


class CharacterPatch(BaseModel):
    description_ar: str | None = None
    personality_ar: str | None = None
    clothing_ar: str | None = None
    status: Literal["draft", "pending_review", "approved", "archived"] | None = None


def register_character_routes(router: APIRouter) -> None:
    @router.get("/characters")
    async def list_characters(
        status: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> list[dict]:
        stmt = select(StudyCharacter).order_by(StudyCharacter.age, StudyCharacter.id)
        if status:
            stmt = stmt.where(StudyCharacter.status == status)
        rows = (await db.execute(stmt)).scalars().all()
        out = []
        for ch in rows:
            assets = (
                await db.execute(
                    select(StudyEducationalAsset).where(StudyEducationalAsset.character_id == ch.id)
                )
            ).scalars().all()
            out.append(_character_out(ch, list(assets)))
        return out

    @router.post("/characters/seed")
    async def seed_characters(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        created = 0
        updated = 0
        archived = 0
        for seed in CHARACTER_SEED:
            exists = (
                await db.execute(
                    select(StudyCharacter).where(StudyCharacter.character_uid == seed["character_uid"])
                )
            ).scalar_one_or_none()
            if exists:
                exists.name_ar = seed["name_ar"]
                exists.age = seed["age"]
                exists.description_ar = seed["description_ar"]
                exists.personality_ar = seed["personality_ar"]
                exists.facial_features_ar = seed["facial_features_ar"]
                exists.hairstyle_ar = seed["hairstyle_ar"]
                exists.clothing_ar = seed["clothing_ar"]
                exists.colour_palette_json = json.dumps(seed["colour_palette"], ensure_ascii=False)
                exists.generation_prompt = _master_prompt(seed, "front")
                if exists.status == "archived":
                    exists.status = "draft"
                updated += 1
                continue
            db.add(
                StudyCharacter(
                    character_uid=seed["character_uid"],
                    name_ar=seed["name_ar"],
                    age=seed["age"],
                    description_ar=seed["description_ar"],
                    personality_ar=seed["personality_ar"],
                    facial_features_ar=seed["facial_features_ar"],
                    hairstyle_ar=seed["hairstyle_ar"],
                    clothing_ar=seed["clothing_ar"],
                    colour_palette_json=json.dumps(seed["colour_palette"], ensure_ascii=False),
                    generation_prompt=_master_prompt(seed, "front"),
                    status="draft",
                    created_by_user_id=user.id,
                )
            )
            created += 1
        for uid in REMOVED_CHARACTER_UIDS:
            row = (
                await db.execute(select(StudyCharacter).where(StudyCharacter.character_uid == uid))
            ).scalar_one_or_none()
            if row and row.status != "archived":
                row.status = "archived"
                archived += 1
        await db.commit()
        return {
            "created": created,
            "updated": updated,
            "archived": archived,
            "total_defined": len(CHARACTER_SEED),
        }

    @router.get("/characters/estimate-masters")
    async def estimate_masters(
        views: str = "front",
        user: User = Depends(require_study_admin),
    ) -> dict:
        view_list = [v.strip() for v in views.split(",") if v.strip()] or ["front"]
        n = len(CHARACTER_SEED) * len(view_list)
        cost = estimate_image_cost_usd(n)
        return {
            "characters": len(CHARACTER_SEED),
            "views": view_list,
            "images": n,
            "estimated_cost_usd": float(cost),
            "currency": "USD",
            "note": "Requires budget_approved=true and paid generation enabled before Grok/Recraft calls.",
            "provider": provider_clients.active_image_provider(),
        }

    @router.post("/characters/generate-masters")
    async def generate_masters(
        body: CharacterGenerateIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        if not paid_generation_on():
            raise HTTPException(403, "Paid generation disabled")
        if not body.budget_approved:
            raise HTTPException(400, "يلزم اعتماد الميزانية قبل التوليد المدفوع")
        img_provider = provider_clients.active_image_provider()
        if img_provider == "grok" and not provider_clients.xai_api_key():
            raise HTTPException(400, "xAI / Grok API key missing (STUDY_XAI_API_KEY)")
        if img_provider == "recraft" and not (settings.study_recraft_api_key or "").strip():
            raise HTTPException(400, "Recraft API key missing")

        views = body.views or ["front"]
        seeds = CHARACTER_SEED
        if body.character_uids:
            seeds = [s for s in CHARACTER_SEED if s["character_uid"] in body.character_uids]
        n = len(seeds) * len(views)
        est = estimate_image_cost_usd(n)

        # Ensure character rows exist
        for seed in CHARACTER_SEED:
            exists = (
                await db.execute(
                    select(StudyCharacter).where(StudyCharacter.character_uid == seed["character_uid"])
                )
            ).scalar_one_or_none()
            if exists:
                continue
            db.add(
                StudyCharacter(
                    character_uid=seed["character_uid"],
                    name_ar=seed["name_ar"],
                    age=seed["age"],
                    description_ar=seed["description_ar"],
                    personality_ar=seed["personality_ar"],
                    facial_features_ar=seed["facial_features_ar"],
                    hairstyle_ar=seed["hairstyle_ar"],
                    clothing_ar=seed["clothing_ar"],
                    colour_palette_json=json.dumps(seed["colour_palette"], ensure_ascii=False),
                    generation_prompt=_master_prompt(seed, "front"),
                    status="draft",
                    created_by_user_id=user.id,
                )
            )
        await db.flush()

        generated = []
        total_cost = Decimal("0")
        for seed in seeds:
            ch = (
                await db.execute(
                    select(StudyCharacter).where(StudyCharacter.character_uid == seed["character_uid"])
                )
            ).scalar_one()
            if ch.status == "approved" and ch.master_asset_id:
                # Do not silently regenerate approved masters
                generated.append({"character_uid": ch.character_uid, "skipped": "already_approved"})
                continue
            char_seed = (abs(hash(ch.character_uid)) % 2_000_000_000) + 17
            ch.seed = char_seed
            for view in views:
                prompt = _master_prompt(seed, view)
                data = await provider_clients.generate_study_image(prompt=prompt)
                try:
                    raw = await provider_clients.extract_image_bytes(data)
                except Exception as e:
                    raise HTTPException(502, f"Image provider returned no image for {ch.name_ar}/{view}: {e}") from e
                cost = estimate_image_cost_usd(1)
                total_cost += cost
                src = str(data.get("_provider") or img_provider)
                model_name = str(
                    data.get("_model")
                    or (settings.study_xai_image_model if src == "grok" else settings.study_recraft_model)
                )
                asset, _ = await persist_asset_bytes(
                    db,
                    data=raw,
                    name_ar=f"{ch.name_ar} — {POSE_AR.get(view, view)}",
                    category="الشخصيات الثابتة",
                    kind="character_pose",
                    tags=[ch.name_ar, view, "master", src],
                    source=src,
                    source_url=None,
                    licence=f"{src}_generated",
                    copyright_notice=f"Generated for Madrasti via {src}; internal educational use.",
                    mime_type="image/png",
                    ext=".png",
                    user_id=user.id,
                    character_id=ch.id,
                    pose=view,
                    expression="neutral",
                    generation_cost_usd=float(cost),
                )
                if view == "front":
                    ch.master_asset_id = asset.id
                    ch.generation_prompt = prompt
                ch.provider = src
                ch.model = model_name
                ch.status = "pending_review"
                ch.total_generation_cost_usd = Decimal(str(ch.total_generation_cost_usd or 0)) + cost
                db.add(
                    StudyProviderUsage(
                        provider=src,
                        operation="character_master",
                        model=model_name,
                        images=1,
                        cost_usd=cost,
                        meta_json=json.dumps({"character_uid": ch.character_uid, "view": view}),
                    )
                )
                generated.append(
                    {
                        "character_uid": ch.character_uid,
                        "view": view,
                        "asset_id": asset.id,
                        "url": asset.public_url,
                        "cost_usd": float(cost),
                    }
                )
        await db.commit()
        return {
            "estimated_cost_usd": float(est),
            "actual_cost_usd": float(total_cost),
            "generated": generated,
            "provider": img_provider,
            "consistency_note": (
                "Masters keep identity via prompt consistency. "
                "Grok image edits can refine identity later; Recraft seed is best-effort only."
            ),
        }

    @router.get("/characters/profiles-for-generation")
    async def profiles_for_generation(
        mode: Literal["auto", "none"] | None = "auto",
        character_ids: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_access),
    ) -> dict:
        """Return approved character profiles for DeepSeek (not the full asset library)."""
        if mode == "none":
            return {"characters": [], "mode": "none"}
        stmt = select(StudyCharacter).where(StudyCharacter.status == "approved")
        if character_ids:
            ids = [int(x) for x in character_ids.split(",") if x.strip().isdigit()]
            stmt = stmt.where(StudyCharacter.id.in_(ids))
        rows = (await db.execute(stmt.order_by(StudyCharacter.age))).scalars().all()
        profiles = []
        for ch in rows:
            master = await db.get(StudyEducationalAsset, ch.master_asset_id) if ch.master_asset_id else None
            profiles.append(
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
        return {"characters": profiles, "mode": mode or "auto"}

    @router.post("/characters/{character_id}/approve")
    async def approve_character(
        character_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        ch = await db.get(StudyCharacter, character_id)
        if not ch:
            raise HTTPException(404, "الشخصية غير موجودة")
        if not ch.master_asset_id:
            raise HTTPException(400, "لا توجد صورة رئيسية للاعتماد")
        ch.status = "approved"
        ch.approved_at = _now()
        await db.commit()
        return {"ok": True, "id": ch.id, "status": ch.status}

    @router.post("/characters/{character_id}/generate-poses")
    async def generate_poses(
        character_id: int,
        body: CharacterPoseGenerateIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        ch = await db.get(StudyCharacter, character_id)
        if not ch:
            raise HTTPException(404, "الشخصية غير موجودة")
        if ch.status != "approved":
            raise HTTPException(400, "يجب اعتماد الشخصية قبل توليد الوضعيات")
        if not body.budget_approved:
            raise HTTPException(400, "يلزم اعتماد الميزانية")
        if not paid_generation_on():
            raise HTTPException(403, "Paid generation disabled")
        poses = [p for p in body.poses if p in POSES] or ["standing"]
        exprs = [e for e in body.expressions if e in EXPRESSIONS] or ["happy"]
        n = len(poses) * len(exprs)
        est = estimate_image_cost_usd(n)
        out = []
        total = Decimal("0")
        for pose in poses:
            for expression in exprs:
                prompt = _pose_prompt(ch, pose, expression)
                data = await provider_clients.generate_study_image(prompt=prompt)
                try:
                    raw = await provider_clients.extract_image_bytes(data)
                except Exception:
                    continue
                cost = estimate_image_cost_usd(1)
                total += cost
                src = str(data.get("_provider") or provider_clients.active_image_provider())
                model_name = str(
                    data.get("_model")
                    or (settings.study_xai_image_model if src == "grok" else settings.study_recraft_model)
                )
                asset, _ = await persist_asset_bytes(
                    db,
                    data=raw,
                    name_ar=f"{ch.name_ar} — {POSE_AR.get(pose)} — {EXPR_AR.get(expression)}",
                    category="الشخصيات الثابتة",
                    kind="character_pose",
                    tags=[ch.name_ar, pose, expression, src],
                    source=src,
                    source_url=None,
                    licence=f"{src}_generated",
                    copyright_notice=f"Generated for Madrasti via {src}",
                    mime_type="image/png",
                    ext=".png",
                    user_id=user.id,
                    character_id=ch.id,
                    pose=pose,
                    expression=expression,
                    generation_cost_usd=float(cost),
                )
                ch.total_generation_cost_usd = Decimal(str(ch.total_generation_cost_usd or 0)) + cost
                db.add(
                    StudyProviderUsage(
                        provider=src,
                        operation="character_pose",
                        model=model_name,
                        images=1,
                        cost_usd=cost,
                        meta_json=json.dumps({"character_id": ch.id, "pose": pose, "expression": expression}),
                    )
                )
                out.append({"asset_id": asset.id, "pose": pose, "expression": expression, "url": asset.public_url})
        await db.commit()
        return {"estimated_cost_usd": float(est), "actual_cost_usd": float(total), "assets": out}

    @router.patch("/characters/{character_id}")
    async def patch_character(
        character_id: int,
        body: CharacterPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(require_study_admin),
    ) -> dict:
        ch = await db.get(StudyCharacter, character_id)
        if not ch:
            raise HTTPException(404, "الشخصية غير موجودة")
        if body.description_ar is not None:
            ch.description_ar = body.description_ar
        if body.personality_ar is not None:
            ch.personality_ar = body.personality_ar
        if body.clothing_ar is not None:
            ch.clothing_ar = body.clothing_ar
        if body.status is not None:
            if body.status == "approved" and not ch.master_asset_id:
                raise HTTPException(400, "لا يمكن الاعتماد بدون صورة رئيسية")
            ch.status = body.status
            if body.status == "approved":
                ch.approved_at = _now()
        await db.commit()
        return _character_out(ch)
