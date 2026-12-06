#!/usr/bin/env python3
"""Apply verified findings from Madrasti-Consolidated-Audit-Corrections.json.

Rules:
- Verify original text against live DB; skip mismatches.
- Skip review_before_apply / verification_required / withdrawn.
- No LLM rewrite; no publish; keep approvals false.
- Preserve IDs, media, templates; sync content.pages canonical source.
"""
from __future__ import annotations

import argparse
import copy
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import settings
from app.modules.study.content_integrity import ensure_canonical_pages

ARROW_SPLIT = re.compile(r"\s*←\s*")
ANS_RE = re.compile(
    r"(?:الإجابة\s*(?:الصحيحة|النموذجية)|الترتيب المرجعي)\s*[:：]\s*(.+)$",
    re.UNICODE,
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _loads(raw: str | None, default: Any) -> Any:
    if not raw:
        return default
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return default


def _sha(s: str) -> str:
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


def _norm_ws(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip())


def _deep_get(obj: Any, pointer: str) -> Any:
    """JSON-pointer-like path: /a/0/b"""
    if not pointer or pointer == "/":
        return obj
    cur = obj
    for part in pointer.strip("/").split("/"):
        if cur is None:
            return None
        if isinstance(cur, list):
            try:
                cur = cur[int(part)]
            except (ValueError, IndexError):
                return None
        elif isinstance(cur, dict):
            cur = cur.get(part)
        else:
            return None
    return cur


def _deep_set(obj: Any, pointer: str, value: Any) -> bool:
    if not pointer or pointer == "/":
        return False
    parts = pointer.strip("/").split("/")
    cur = obj
    for part in parts[:-1]:
        if isinstance(cur, list):
            cur = cur[int(part)]
        elif isinstance(cur, dict):
            if part not in cur:
                return False
            cur = cur[part]
        else:
            return False
    last = parts[-1]
    if isinstance(cur, list):
        cur[int(last)] = value
        return True
    if isinstance(cur, dict):
        cur[last] = value
        return True
    return False


def _parse_arrow_seq(feedback: str) -> list[str]:
    m = ANS_RE.search(_norm_ws(feedback))
    blob = m.group(1).rstrip(".").strip() if m else ""
    if "←" not in blob:
        return []
    return [p.strip() for p in ARROW_SPLIT.split(blob) if p.strip()]


def _extract_model_answer(text: str) -> str:
    m = ANS_RE.search(_norm_ws(text))
    if not m:
        return ""
    return m.group(1).rstrip(".").strip()


def _withdrawn_keys(doc: dict[str, Any]) -> set[tuple[Any, ...]]:
    out: set[tuple[Any, ...]] = set()
    for w in doc.get("withdrawn_or_not_mandatory") or []:
        if not isinstance(w, dict):
            continue
        out.add((w.get("lesson_id"), w.get("activity_id"), w.get("finding_id")))
        # also block by lesson alone for الاثنين-style withdrawals
        if w.get("lesson_id") is not None and w.get("activity_id") is None and w.get("finding_id") is None:
            out.add((w.get("lesson_id"), None, None))
    return out


def _is_withdrawn(finding: dict[str, Any], withdrawn: set[tuple[Any, ...]]) -> bool:
    lid = finding.get("lesson_id")
    aid = finding.get("activity_id")
    fid = finding.get("finding_id")
    if (lid, aid, fid) in withdrawn:
        return True
    if (lid, None, None) in withdrawn:
        return True
    # preserve الاثنين — never apply corrections mentioning الاثنان as replacement for الاثنين
    ev = finding.get("evidence") or {}
    proposed = str(ev.get("proposed") or "")
    original = str(ev.get("original") or "")
    if "الاثنين" in original and "الاثنان" in proposed:
        return True
    return False


def _find_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in here.parents:
        if (parent / "content").is_dir() and (parent / "apps" / "api").is_dir():
            return parent
    return Path("/www/madrasti")


async def _load_live(conn) -> dict[str, Any]:
    lessons = (
        await conn.execute(
            text(
                """
                SELECT id, slug, title, status, external_id, current_version,
                       linguistic_approved, educational_approved,
                       library_meta_json, tags_json
                FROM study_lessons
                ORDER BY id
                """
            )
        )
    ).mappings().all()
    by_id: dict[int, dict[str, Any]] = {}
    for lr in lessons:
        lid = int(lr["id"])
        ver_no = int(lr["current_version"] or 1)
        ver = (
            await conn.execute(
                text(
                    """
                    SELECT id, version, status, content_json, objectives
                    FROM study_lesson_versions
                    WHERE lesson_id=:lid AND version=:ver LIMIT 1
                    """
                ),
                {"lid": lid, "ver": ver_no},
            )
        ).mappings().first()
        acts = (
            await conn.execute(
                text(
                    """
                    SELECT id, title, activity_type, sequence, payload_json, lesson_version
                    FROM study_activities
                    WHERE lesson_id=:lid AND lesson_version=:ver
                    ORDER BY sequence, id
                    """
                ),
                {"lid": lid, "ver": ver_no},
            )
        ).mappings().all()
        content = _loads(ver["content_json"] if ver else None, {})
        by_id[lid] = {
            "lesson": dict(lr),
            "version": dict(ver) if ver else None,
            "content": content if isinstance(content, dict) else {},
            "library_meta": _loads(lr["library_meta_json"], {}),
            "activities": {
                int(a["id"]): {
                    **dict(a),
                    "payload": _loads(a["payload_json"], {}),
                }
                for a in acts
            },
        }
    return by_id


def _payload_equals_evidence(live: dict[str, Any], evidence_payload: dict[str, Any]) -> bool:
    """Loose equality on critical empty-fields for defect confirmation."""
    if not isinstance(live, dict) or not isinstance(evidence_payload, dict):
        return False
    # Compare key structural emptiness / prompts
    for key in ("exchange_kind", "prompt", "feedback", "word", "sentence"):
        if key in evidence_payload and live.get(key) != evidence_payload.get(key):
            # allow feedback/prompt match only when both exist
            if key in ("prompt", "feedback", "exchange_kind") and live.get(key) != evidence_payload.get(key):
                return False
    if "letters" in evidence_payload and list(live.get("letters") or []) != list(evidence_payload.get("letters") or []):
        return False
    if "cards" in evidence_payload and list(live.get("cards") or []) != list(evidence_payload.get("cards") or []):
        return False
    if "items" in evidence_payload:
        live_items = live.get("items") or []
        ev_items = evidence_payload.get("items") or []
        if len(live_items) != len(ev_items):
            return False
        for li, ei in zip(live_items, ev_items):
            if not isinstance(li, dict) or not isinstance(ei, dict):
                return False
            if str(li.get("id")) != str(ei.get("id")):
                return False
            if str(li.get("prompt") or "") != str(ei.get("prompt") or ""):
                return False
            if str(li.get("answer") or "") != str(ei.get("answer") or ""):
                return False
            if list(li.get("answers") or []) != list(ei.get("answers") or []):
                return False
    if "tokens" in evidence_payload:
        # token texts should match (ids may differ)
        lt = [str(t.get("text") if isinstance(t, dict) else t) for t in (live.get("tokens") or [])]
        et = [str(t.get("text") if isinstance(t, dict) else t) for t in (evidence_payload.get("tokens") or [])]
        if lt != et:
            return False
    return True


def _restore_letter_order(payload: dict[str, Any]) -> dict[str, Any] | None:
    seq = _parse_arrow_seq(str(payload.get("feedback") or ""))
    if not seq:
        return None
    # unique ids for duplicate letters
    tokens = []
    counts: dict[str, int] = {}
    for ch in seq:
        counts[ch] = counts.get(ch, 0) + 1
        n = counts[ch]
        tid = f"t-{ch}-{n}" if counts[ch] > 1 or seq.count(ch) > 1 else f"t-{ch}"
        # simpler unique: index based
    tokens = [{"id": f"t{i+1}", "text": ch} for i, ch in enumerate(seq)]
    # shuffle display order? keep answer order in letters/answer; tokens can be same order
    # For gameplay, tokens are usually shuffled — keep as-is answer order (engine may shuffle client-side)
    out = copy.deepcopy(payload)
    out["word"] = "".join(seq)
    out["letters"] = list(seq)
    out["answer"] = list(seq)
    out["tokens"] = tokens
    out["correct_token_ids"] = [t["id"] for t in tokens]
    return out


def _restore_sentence_order(payload: dict[str, Any]) -> dict[str, Any] | None:
    seq = _parse_arrow_seq(str(payload.get("feedback") or ""))
    tokens = payload.get("tokens") or []
    if not seq or not tokens:
        return None
    by_text: dict[str, list[str]] = {}
    for t in tokens:
        if not isinstance(t, dict):
            continue
        by_text.setdefault(str(t.get("text") or ""), []).append(str(t.get("id")))
    correct_ids: list[str] = []
    answer_texts: list[str] = []
    for part in seq:
        ids = by_text.get(part) or []
        if not ids:
            return None
        correct_ids.append(ids.pop(0))
        answer_texts.append(part)
    out = copy.deepcopy(payload)
    out["answer"] = answer_texts
    out["correct_token_ids"] = correct_ids
    out["sentence"] = " ".join(answer_texts)
    return out


def _restore_story_order(payload: dict[str, Any]) -> dict[str, Any] | None:
    seq = _parse_arrow_seq(str(payload.get("feedback") or ""))
    if not seq:
        return None
    out = copy.deepcopy(payload)
    out["cards"] = [
        {"id": f"c{i+1}", "text": part, "order": i} for i, part in enumerate(seq)
    ]
    return out


def _restore_fill_blank(payload: dict[str, Any], evidence: dict[str, Any]) -> dict[str, Any] | None:
    out = copy.deepcopy(payload)
    items = out.get("items")
    if not isinstance(items, list) or not items:
        return None
    verified = evidence.get("verified_empty_items") or []
    by_id = {}
    for row in verified:
        if isinstance(row, dict) and isinstance(row.get("item"), dict):
            by_id[str(row["item"].get("id"))] = str(row.get("reference_from_explanation") or "").strip()
    changed = False
    for it in items:
        if not isinstance(it, dict):
            continue
        if str(it.get("answer") or "").strip() or list(it.get("answers") or []):
            continue
        ans = by_id.get(str(it.get("id"))) or _extract_model_answer(str(it.get("explanation") or ""))
        if not ans:
            return None
        it["answer"] = ans
        it["answers"] = [ans]
        it["accepted_answers"] = [ans]
        it["blanks"] = [ans]
        changed = True
    return out if changed else None


def _plan_finding(
    finding: dict[str, Any],
    live: dict[str, Any],
    withdrawn: set[tuple[Any, ...]],
) -> dict[str, Any]:
    fid = finding.get("finding_id")
    base = {
        "finding_id": fid,
        "lesson_id": finding.get("lesson_id"),
        "external_id": finding.get("external_id"),
        "activity_id": finding.get("activity_id"),
        "page_id": finding.get("page_id"),
        "category": finding.get("category"),
        "disposition": finding.get("disposition"),
        "action_ar": finding.get("action_ar"),
    }
    if _is_withdrawn(finding, withdrawn):
        return {**base, "decision": "rejected", "reason": "withdrawn_or_not_mandatory"}

    disp = finding.get("disposition")
    if disp in ("review_before_apply", "verification_required"):
        return {
            **base,
            "decision": "deferred",
            "reason": f"disposition={disp} — requires human linguistic/pedagogical review before apply",
        }
    if disp == "confirmed_export_observation_live_verification_required":
        return {
            **base,
            "decision": "deferred",
            "reason": "export/API observation — verify student delivery stripping separately; no content rewrite",
        }

    lid = int(finding["lesson_id"])
    row = live.get(lid)
    if not row:
        return {**base, "decision": "rejected", "reason": "lesson_not_found_in_db"}

    cat = finding.get("category")
    evidence = finding.get("evidence") or {}

    # ---- exact text proposals ----
    if disp == "exact_text_proposal":
        path = evidence.get("payload_path") or evidence.get("field")
        original = evidence.get("original")
        proposed = evidence.get("proposed")
        if path is None or original is None or proposed is None:
            return {**base, "decision": "rejected", "reason": "incomplete_evidence"}
        if "الاثنين" in str(original) and "الاثنان" in str(proposed):
            return {**base, "decision": "rejected", "reason": "withdrawn_alithnayn_spelling"}

        if str(path).startswith("stored.library_meta.") or str(path).startswith("library_meta."):
            field = str(path).split(".")[-1]
            live_val = (row["library_meta"] or {}).get(field) if isinstance(row["library_meta"], dict) else None
            if live_val != original:
                return {
                    **base,
                    "decision": "rejected",
                    "reason": "original_mismatch",
                    "live_value": live_val,
                    "reported_original": original,
                }
            return {
                **base,
                "decision": "apply",
                "target": "library_meta",
                "field": field,
                "before": original,
                "after": proposed,
                "affected_fields": [f"library_meta.{field}"],
            }

        aid = finding.get("activity_id")
        if aid is None:
            return {**base, "decision": "rejected", "reason": "missing_activity_id_for_payload_path"}
        act = row["activities"].get(int(aid))
        if not act:
            return {**base, "decision": "rejected", "reason": "activity_not_found"}
        live_val = _deep_get(act["payload"], str(path))
        if live_val != original:
            return {
                **base,
                "decision": "rejected",
                "reason": "original_mismatch",
                "live_value": live_val,
                "reported_original": original,
                "payload_path": path,
            }
        return {
            **base,
            "decision": "apply",
            "target": "activity_payload",
            "activity_id": int(aid),
            "payload_path": path,
            "before": original,
            "after": proposed,
            "affected_fields": [f"activity:{aid}{path}"],
        }

    # ---- confirmed data defects ----
    if disp == "confirmed_data_defect":
        if cat == "image_prompt_in_content":
            page_id = finding.get("page_id")
            page_text = evidence.get("page_text")
            brief = (evidence.get("image_brief") or {}).get("brief_ar")
            pages = row["content"].get("pages") if isinstance(row["content"].get("pages"), list) else []
            page = next((p for p in pages if isinstance(p, dict) and str(p.get("id")) == str(page_id)), None)
            if not page:
                return {**base, "decision": "rejected", "reason": "page_not_found"}
            live_text = str(page.get("text") or "")
            if page_text is not None and live_text != page_text:
                return {
                    **base,
                    "decision": "rejected",
                    "reason": "original_mismatch",
                    "live_value": live_text,
                    "reported_original": page_text,
                }
            # Only clear when student text is clearly the image brief
            if brief and live_text.strip() == str(brief).strip():
                return {
                    **base,
                    "decision": "apply",
                    "target": "page_text_clear_image_prompt",
                    "page_id": page_id,
                    "before": live_text,
                    "after": "",
                    "affected_fields": [f"content.pages[id={page_id}].text"],
                    "note": "Cleared image-generation brief from student-facing page text; image URL preserved",
                }
            return {
                **base,
                "decision": "rejected",
                "reason": "page_text_not_equal_to_image_brief",
                "live_value": live_text,
                "brief": brief,
            }

        if cat == "missing_exercise_data":
            aid = finding.get("activity_id")
            if aid is None:
                return {**base, "decision": "rejected", "reason": "missing_activity_id"}
            act = row["activities"].get(int(aid))
            if not act:
                return {**base, "decision": "rejected", "reason": "activity_not_found"}
            ev_payload = evidence.get("original_payload") or {}
            live_payload = act["payload"] if isinstance(act["payload"], dict) else {}
            if not _payload_equals_evidence(live_payload, ev_payload):
                return {
                    **base,
                    "decision": "rejected",
                    "reason": "payload_mismatch_vs_evidence",
                    "live_exchange_kind": live_payload.get("exchange_kind"),
                    "evidence_exchange_kind": ev_payload.get("exchange_kind"),
                }
            kind = str(live_payload.get("exchange_kind") or "")
            restored = None
            if kind == "letter_order":
                restored = _restore_letter_order(live_payload)
            elif kind == "sentence_order":
                restored = _restore_sentence_order(live_payload)
            elif kind == "story_order":
                restored = _restore_story_order(live_payload)
            elif kind == "fill_blank":
                restored = _restore_fill_blank(live_payload, evidence)
            else:
                return {**base, "decision": "rejected", "reason": f"unsupported_exchange_kind:{kind}"}
            if not restored:
                return {**base, "decision": "rejected", "reason": "could_not_restore_from_verified_feedback"}
            return {
                **base,
                "decision": "apply",
                "target": "activity_payload_replace",
                "activity_id": int(aid),
                "before": live_payload,
                "after": restored,
                "affected_fields": [f"activity:{aid}.payload"],
                "exchange_kind": kind,
            }

        if cat == "rubric":
            aid = finding.get("activity_id")
            act = row["activities"].get(int(aid)) if aid is not None else None
            if not act:
                return {**base, "decision": "rejected", "reason": "activity_not_found"}
            ev_payload = evidence.get("original_payload") or {}
            live_payload = act["payload"] if isinstance(act["payload"], dict) else {}
            live_rubric = live_payload.get("rubric")
            ev_rubric = ev_payload.get("rubric")
            if live_rubric != ev_rubric:
                return {
                    **base,
                    "decision": "rejected",
                    "reason": "rubric_mismatch",
                    "live_rubric": live_rubric,
                    "reported_rubric": ev_rubric,
                }
            # Apply known safe criterion swap for alif tracing only
            new_rubric = copy.deepcopy(live_rubric) if isinstance(live_rubric, list) else None
            if not new_rubric:
                return {**base, "decision": "rejected", "reason": "empty_rubric"}
            changed = False
            for item in new_rubric:
                if isinstance(item, dict) and item.get("criterion") == "موضع النقاط":
                    # For letter ا (alif) — no dots
                    letter = str(live_payload.get("letter") or "")
                    if letter == "ا":
                        item["criterion"] = "خلو الحرف من النقاط"
                        changed = True
            if not changed:
                return {**base, "decision": "deferred", "reason": "rubric_criterion_not_auto_mapped"}
            after = copy.deepcopy(live_payload)
            after["rubric"] = new_rubric
            return {
                **base,
                "decision": "apply",
                "target": "activity_payload_replace",
                "activity_id": int(aid),
                "before": live_payload,
                "after": after,
                "affected_fields": [f"activity:{aid}.payload.rubric"],
            }

        return {**base, "decision": "deferred", "reason": f"confirmed_defect_category_not_auto_handled:{cat}"}

    return {**base, "decision": "deferred", "reason": f"unhandled_disposition:{disp}"}


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--corrections",
        default=str(Path.home() / "Downloads" / "Madrasti-Consolidated-Audit-Corrections.json"),
    )
    ap.add_argument("--out-dir", default="")
    ap.add_argument("--apply", action="store_true", help="Persist verified corrections (default dry-run)")
    args = ap.parse_args()

    corrections_path = Path(args.corrections)
    doc = json.loads(corrections_path.read_text(encoding="utf-8"))
    root = _find_repo_root()
    out_dir = Path(args.out_dir) if args.out_dir else (root / "content" / "exports" / "audit-corrections")
    out_dir.mkdir(parents=True, exist_ok=True)

    withdrawn = _withdrawn_keys(doc)
    eng = create_async_engine(settings.database_url)

    async with eng.connect() as conn:
        live = await _load_live(conn)
        plans = [_plan_finding(f, live, withdrawn) for f in (doc.get("findings") or [])]

        apply_plans = [p for p in plans if p.get("decision") == "apply"]
        deferred = [p for p in plans if p.get("decision") == "deferred"]
        rejected = [p for p in plans if p.get("decision") == "rejected"]

        dry = {
            "generated_at": _now(),
            "mode": "apply" if args.apply else "dry_run",
            "corrections_file": str(corrections_path),
            "corrections_sha256": _sha(corrections_path.read_text(encoding="utf-8")),
            "db_lesson_count": len(live),
            "findings_total": len(plans),
            "apply_count": len(apply_plans),
            "deferred_count": len(deferred),
            "rejected_count": len(rejected),
            "plans": plans,
        }
        (out_dir / "MADRASTI_CORRECTION_DRY_RUN.json").write_text(
            json.dumps(dry, ensure_ascii=False, indent=2), encoding="utf-8"
        )

        changelog: list[dict[str, Any]] = []
        unresolved = deferred + rejected
        touched_lessons: set[int] = set()

        if args.apply and apply_plans:
            # Use a transaction for writes
            async with eng.begin() as wconn:
                # reload mutable copies inside write connection
                live_w = await _load_live(wconn)
                for plan in apply_plans:
                    lid = int(plan["lesson_id"])
                    row = live_w.get(lid)
                    if not row:
                        unresolved.append({**plan, "decision": "rejected", "reason": "missing_at_apply"})
                        continue
                    target = plan.get("target")
                    changed = False
                    if target == "activity_payload":
                        aid = int(plan["activity_id"])
                        act = row["activities"].get(aid)
                        if not act:
                            unresolved.append({**plan, "decision": "rejected", "reason": "activity_missing_at_apply"})
                            continue
                        payload = copy.deepcopy(act["payload"])
                        live_val = _deep_get(payload, plan["payload_path"])
                        if live_val != plan["before"]:
                            unresolved.append(
                                {
                                    **plan,
                                    "decision": "rejected",
                                    "reason": "race_original_mismatch_at_apply",
                                    "live_value": live_val,
                                }
                            )
                            continue
                        if not _deep_set(payload, plan["payload_path"], plan["after"]):
                            unresolved.append({**plan, "decision": "rejected", "reason": "deep_set_failed"})
                            continue
                        await wconn.execute(
                            text(
                                "UPDATE study_activities SET payload_json=:pj WHERE id=:id"
                            ),
                            {"pj": json.dumps(payload, ensure_ascii=False), "id": aid},
                        )
                        act["payload"] = payload
                        changed = True
                    elif target == "activity_payload_replace":
                        aid = int(plan["activity_id"])
                        act = row["activities"].get(aid)
                        if not act:
                            unresolved.append({**plan, "decision": "rejected", "reason": "activity_missing_at_apply"})
                            continue
                        if not _payload_equals_evidence(act["payload"], plan["before"]):
                            unresolved.append(
                                {**plan, "decision": "rejected", "reason": "race_payload_mismatch_at_apply"}
                            )
                            continue
                        await wconn.execute(
                            text(
                                "UPDATE study_activities SET payload_json=:pj WHERE id=:id"
                            ),
                            {
                                "pj": json.dumps(plan["after"], ensure_ascii=False),
                                "id": aid,
                            },
                        )
                        act["payload"] = plan["after"]
                        changed = True
                    elif target == "page_text_clear_image_prompt":
                        content = copy.deepcopy(row["content"])
                        pages = content.get("pages") if isinstance(content.get("pages"), list) else []
                        page = next(
                            (
                                p
                                for p in pages
                                if isinstance(p, dict) and str(p.get("id")) == str(plan.get("page_id"))
                            ),
                            None,
                        )
                        if not page or str(page.get("text") or "") != str(plan.get("before") or ""):
                            unresolved.append(
                                {**plan, "decision": "rejected", "reason": "race_page_text_mismatch_at_apply"}
                            )
                            continue
                        page["text"] = ""
                        # keep image fields intact
                        lesson_blob = {
                            "pages": pages,
                            "content": {**content, "pages": pages},
                        }
                        # ensure_canonical_pages expects lesson with content.pages
                        fixed = ensure_canonical_pages(
                            {
                                "pages": pages,
                                "content": content,
                            }
                        )
                        content = fixed.get("content") if isinstance(fixed.get("content"), dict) else content
                        content["pages"] = fixed.get("pages") or pages
                        ver = row["version"]
                        if not ver:
                            unresolved.append({**plan, "decision": "rejected", "reason": "missing_version_row"})
                            continue
                        await wconn.execute(
                            text(
                                "UPDATE study_lesson_versions SET content_json=:cj WHERE id=:id"
                            ),
                            {
                                "cj": json.dumps(content, ensure_ascii=False),
                                "id": int(ver["id"]),
                            },
                        )
                        row["content"] = content
                        changed = True
                    elif target == "library_meta":
                        meta = copy.deepcopy(row["library_meta"]) if isinstance(row["library_meta"], dict) else {}
                        field = plan["field"]
                        if meta.get(field) != plan["before"]:
                            unresolved.append(
                                {**plan, "decision": "rejected", "reason": "race_library_meta_mismatch"}
                            )
                            continue
                        meta[field] = plan["after"]
                        await wconn.execute(
                            text(
                                "UPDATE study_lessons SET library_meta_json=:mj, linguistic_approved=0, educational_approved=0 WHERE id=:id"
                            ),
                            {"mj": json.dumps(meta, ensure_ascii=False), "id": lid},
                        )
                        row["library_meta"] = meta
                        changed = True
                    else:
                        unresolved.append({**plan, "decision": "rejected", "reason": f"unknown_target:{target}"})
                        continue

                    if changed:
                        # Keep approvals pending on touched lessons
                        await wconn.execute(
                            text(
                                "UPDATE study_lessons SET linguistic_approved=0, educational_approved=0 WHERE id=:id"
                            ),
                            {"id": lid},
                        )
                        touched_lessons.add(lid)
                        changelog.append(
                            {
                                **plan,
                                "applied_at": _now(),
                                "applied": True,
                            }
                        )

        # Export corrected library snapshot (read after apply)
        async with eng.connect() as rconn:
            live2 = await _load_live(rconn)

    await eng.dispose()

    lessons_export = []
    for lid, row in sorted(live2.items()):
        lr = row["lesson"]
        lessons_export.append(
            {
                "id": lid,
                "external_id": lr.get("external_id"),
                "title": lr.get("title"),
                "status": lr.get("status"),
                "current_version": lr.get("current_version"),
                "linguistic_approved": bool(lr.get("linguistic_approved")),
                "educational_approved": bool(lr.get("educational_approved")),
                "library_meta": row.get("library_meta"),
                "content": row.get("content"),
                "pages": (row.get("content") or {}).get("pages"),
                "activities": [
                    {
                        "id": a["id"],
                        "title": a["title"],
                        "activity_type": a["activity_type"],
                        "sequence": a["sequence"],
                        "payload": a["payload"],
                    }
                    for a in sorted(row["activities"].values(), key=lambda x: (x.get("sequence") or 0, x["id"]))
                ],
                "touched_by_corrections": lid in touched_lessons,
            }
        )

    corrected = {
        "exported_at": _now(),
        "export_mode": "post_correction_snapshot" if args.apply else "pre_correction_snapshot",
        "database_modifications": bool(args.apply),
        "corrections_sha256": dry["corrections_sha256"],
        "lesson_count": len(lessons_export),
        "touched_lesson_ids": sorted(touched_lessons),
        "lessons": lessons_export,
        "note": "Approvals remain false for touched lessons. No publish performed.",
    }
    (out_dir / "MADRASTI_ALL_LESSONS_CORRECTED.json").write_text(
        json.dumps(corrected, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    (out_dir / "MADRASTI_CORRECTION_CHANGELOG.json").write_text(
        json.dumps(
            {
                "generated_at": _now(),
                "applied": bool(args.apply),
                "change_count": len(changelog),
                "changes": changelog,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    (out_dir / "MADRASTI_UNRESOLVED_ISSUES.json").write_text(
        json.dumps(
            {
                "generated_at": _now(),
                "count": len(unresolved),
                "issues": unresolved,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )

    validation = {
        "generated_at": _now(),
        "mode": "apply" if args.apply else "dry_run",
        "database_backup_required": True,
        "database_modified": bool(args.apply),
        "published": False,
        "linguistic_educational_approvals_granted": False,
        "llm_rewrite_used": False,
        "architecture_changed": False,
        "counts": {
            "findings": len(plans),
            "applied": len(changelog),
            "deferred": len([u for u in unresolved if u.get("decision") == "deferred"]),
            "rejected": len([u for u in unresolved if u.get("decision") == "rejected"]),
            "touched_lessons": len(touched_lessons),
        },
        "integrity_notes": [
            "Only exact_text_proposal and selected confirmed_data_defect items were auto-eligible.",
            "review_before_apply and verification_required were not applied.",
            "Withdrawn items (including الاثنين) were blocked.",
            "Image briefs cleared from page.text only when text exactly matched image brief.",
            "Missing exercise keys restored only from verified feedback/explanation already present in payload.",
            "Student progress/assignments/media IDs were not rewritten.",
            "Run content protection suite separately for structural gates.",
        ],
        "remaining_limitations": [
            "Most linguistic_pedagogical proposals remain deferred pending educator review.",
            "Hidden-audio student delivery needs live API strip verification (not a text rewrite).",
            "Audio readiness / image-only pedagogical checks not auto-applied.",
            "Interactive scoring engine not executed in this script.",
        ],
        "outputs": {
            "corrected_library": str(out_dir / "MADRASTI_ALL_LESSONS_CORRECTED.json"),
            "changelog": str(out_dir / "MADRASTI_CORRECTION_CHANGELOG.json"),
            "unresolved": str(out_dir / "MADRASTI_UNRESOLVED_ISSUES.json"),
            "dry_run": str(out_dir / "MADRASTI_CORRECTION_DRY_RUN.json"),
        },
    }
    (out_dir / "MADRASTI_FINAL_VALIDATION_REPORT.json").write_text(
        json.dumps(validation, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(json.dumps(validation, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    import asyncio

    asyncio.run(main())
