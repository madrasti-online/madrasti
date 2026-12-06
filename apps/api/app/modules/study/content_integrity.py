"""Mandatory referential integrity for lessons.

Validates that pages, activities, navigation flow, images, audio and versions
are consistent. Used by repair, import, generation and publish gates.
"""

from __future__ import annotations

from typing import Any

from app.modules.study.arabic_integrity import canonical_arabic, script_sha256
from app.modules.study.lesson_flow import build_default_flow, ensure_flow


def _pages(lesson: dict[str, Any]) -> list[dict[str, Any]]:
    content = lesson.get("content") if isinstance(lesson.get("content"), dict) else {}
    # Canonical educational source is always content.pages
    pages = content.get("pages") if isinstance(content.get("pages"), list) else None
    if pages is None:
        pages = lesson.get("pages") or []
    return [p for p in pages if isinstance(p, dict)]


def ensure_canonical_pages(lesson: dict[str, Any]) -> dict[str, Any]:
    """Single source of truth: content.pages. Mirror to lesson.pages / lesson.flow."""
    from copy import deepcopy

    content = dict(lesson.get("content") or {})
    pages = content.get("pages") if isinstance(content.get("pages"), list) else None
    if pages is None:
        pages = [p for p in (lesson.get("pages") or []) if isinstance(p, dict)]
        content["pages"] = deepcopy(pages)
    else:
        content["pages"] = pages
    if content.get("flow") is None and lesson.get("flow") is not None:
        content["flow"] = lesson.get("flow")
    lesson["content"] = content
    lesson["pages"] = deepcopy(content["pages"])
    if content.get("flow") is not None:
        lesson["flow"] = content.get("flow")
    return lesson


def _flow(lesson: dict[str, Any]) -> list[dict[str, Any]]:
    content = lesson.get("content") if isinstance(lesson.get("content"), dict) else {}
    flow = content.get("flow") or lesson.get("flow") or []
    return flow if isinstance(flow, list) else []


def _activities(lesson: dict[str, Any]) -> list[dict[str, Any]]:
    return [a for a in (lesson.get("activities") or []) if isinstance(a, dict)]


def validate_referential_integrity(lesson: dict[str, Any]) -> dict[str, Any]:
    """Return {ok, issues[]} with severity high/critical for blockers."""
    issues: list[dict[str, Any]] = []
    pages = _pages(lesson)
    flow = _flow(lesson)
    activities = _activities(lesson)
    page_ids = {str(p.get("id")) for p in pages if p.get("id") is not None}
    act_ids = {int(a["id"]) for a in activities if a.get("id") is not None}

    # Detect dual-write drift between export mirrors
    top_pages = lesson.get("pages")
    if isinstance(top_pages, list) and top_pages:
        import json as _json

        if _json.dumps(top_pages, ensure_ascii=False, sort_keys=True) != _json.dumps(
            pages, ensure_ascii=False, sort_keys=True
        ):
            issues.append(
                {
                    "code": "pages_content_pages_mismatch",
                    "severity": "critical",
                    "message": "lesson.pages يختلف عن content.pages — المصدر المعتمد هو content.pages",
                }
            )

    if not pages:
        issues.append(
            {
                "code": "missing_pages",
                "severity": "critical",
                "message": "لا توجد صفحات في الدرس",
            }
        )

    # Every page must be reachable from flow
    flow_page_ids = {
        str(s.get("page_id"))
        for s in flow
        if isinstance(s, dict) and s.get("kind") == "page" and s.get("page_id") is not None
    }
    # student_hidden illustration-only pages are deliberately excluded from the learner flow
    # (lesson_flow.build_default_flow), so they must not be required to appear in it.
    hidden_page_ids = {
        str(p.get("id")) for p in pages if p.get("id") is not None and p.get("student_hidden") is True
    }
    for pid in page_ids:
        if pid in hidden_page_ids:
            continue
        if flow and pid not in flow_page_ids:
            issues.append(
                {
                    "code": "page_not_in_flow",
                    "severity": "critical",
                    "message": f"الصفحة {pid} غير موجودة في مسار التنقل",
                    "page_id": pid,
                }
            )

    # Flow must not reference missing pages/activities
    for s in flow:
        if not isinstance(s, dict):
            continue
        if s.get("kind") == "page":
            pid = str(s.get("page_id"))
            if pid not in page_ids:
                issues.append(
                    {
                        "code": "flow_missing_page",
                        "severity": "critical",
                        "message": f"مسار التنقل يشير إلى صفحة مفقودة: {pid}",
                        "page_id": pid,
                    }
                )
        if s.get("kind") == "activity":
            try:
                aid = int(s.get("activity_id"))
            except (TypeError, ValueError):
                issues.append(
                    {
                        "code": "flow_invalid_activity_id",
                        "severity": "critical",
                        "message": "معرّف نشاط غير صالح في المسار",
                    }
                )
                continue
            if aid not in act_ids:
                issues.append(
                    {
                        "code": "flow_missing_activity",
                        "severity": "critical",
                        "message": f"مسار التنقل يشير إلى نشاط مفقود: {aid}",
                        "activity_id": aid,
                    }
                )

    # Activities in lesson should appear in flow when flow exists
    if flow and act_ids:
        flow_acts = {
            int(s.get("activity_id"))
            for s in flow
            if isinstance(s, dict) and s.get("kind") == "activity" and s.get("activity_id") is not None
        }
        for aid in act_ids:
            if aid not in flow_acts:
                issues.append(
                    {
                        "code": "activity_not_in_flow",
                        "severity": "high",
                        "message": f"النشاط {aid} غير موجود في مسار التنقل",
                        "activity_id": aid,
                    }
                )

    # Media associations: if page has audio timings, script/text must match count roughly
    for p in pages:
        pid = p.get("id")
        text = canonical_arabic(str(p.get("text") or p.get("recording_script_ar") or ""))
        script = canonical_arabic(str(p.get("recording_script_ar") or text))
        timings = p.get("word_timings")
        audio = p.get("audio") or p.get("audio_url")
        if timings and isinstance(timings, list) and timings:
            if not audio:
                issues.append(
                    {
                        "code": "timings_without_audio",
                        "severity": "high",
                        "message": f"توقيتات بدون صوت في الصفحة {pid}",
                        "page_id": pid,
                    }
                )
            # script mismatch vs timings length / sha
            words = [w for w in script.replace("\n", " ").split(" ") if w]
            # Arabic word approx
            import re

            ar_words = re.findall(r"[\u0600-\u06FF0-9]+", script)
            mismatch = False
            if ar_words and abs(len(ar_words) - len(timings)) > max(1, len(ar_words) // 5):
                mismatch = True
            else:
                script_norm = {re.sub(r"[\u064B-\u0652]", "", w) for w in ar_words}
                for t in timings:
                    tw = re.sub(r"[\u064B-\u0652]", "", str((t or {}).get("text") or ""))
                    if tw and tw not in script_norm:
                        mismatch = True
                        break
            if mismatch:
                issues.append(
                    {
                        "code": "audio_timing_script_mismatch",
                        "severity": "critical",
                        "message": f"توقيتات الصوت لا تطابق نص التسجيل في الصفحة {pid}",
                        "page_id": pid,
                        "script_words": len(ar_words),
                        "timing_words": len(timings),
                    }
                )
            stored_sha = p.get("script_sha256")
            if stored_sha and stored_sha != script_sha256(script):
                issues.append(
                    {
                        "code": "audio_script_sha_mismatch",
                        "severity": "critical",
                        "message": f"بصمة نص التسجيل لا تطابق النص الحالي في الصفحة {pid}",
                        "page_id": pid,
                    }
                )

        # dangling image alt without image
        if (p.get("image_alt") and not (p.get("image") or p.get("image_url"))) and not str(
            p.get("image_alt")
        ).startswith("رسم"):
            pass  # soft

    # Status consistency
    status = str(lesson.get("status") or "")
    version_status = lesson.get("version_status")
    if version_status and status and str(version_status) != status:
        issues.append(
            {
                "code": "status_version_mismatch",
                "severity": "high",
                "message": f"حالة الدرس ({status}) تختلف عن حالة الإصدار ({version_status})",
            }
        )
    if status == "draft" and bool(lesson.get("school_distributed")):
        issues.append(
            {
                "code": "draft_still_distributed",
                "severity": "high",
                "message": "مسودة لا يجوز أن تكون موزّعة على المدارس",
            }
        )
    if status == "draft" and (
        lesson.get("linguistic_approved") or lesson.get("educational_approved")
    ):
        # Approvals on draft after repair are OK only if unchanged; flag if repair_meta says changed
        if (lesson.get("repair_meta") or {}).get("changed"):
            issues.append(
                {
                    "code": "draft_with_approvals_after_repair",
                    "severity": "medium",
                    "message": "مسودة مُصلَحة ما زالت تحمل موافقات سابقة",
                }
            )

    # Version number present
    if lesson.get("current_version") is None:
        issues.append(
            {
                "code": "missing_version",
                "severity": "high",
                "message": "رقم الإصدار مفقود",
            }
        )

    blocking = sum(1 for i in issues if i.get("severity") in ("critical", "high"))
    return {
        "ok": blocking == 0,
        "blocking_count": blocking,
        "issue_count": len(issues),
        "issues": issues,
        "page_count": len(pages),
        "activity_count": len(activities),
        "flow_step_count": len(flow),
    }


def sync_flow_to_content(
    lesson: dict[str, Any],
    *,
    force_rebuild: bool = False,
) -> dict[str, Any]:
    """Ensure content.flow matches pages + activities. Mutates and returns lesson."""
    lesson = ensure_canonical_pages(lesson)
    content = dict(lesson.get("content") or {})
    pages = [p for p in (content.get("pages") or []) if isinstance(p, dict)]
    activities = _activities(lesson)
    cover = lesson.get("cover_url")
    if force_rebuild or not content.get("flow"):
        flow = build_default_flow(pages=pages, activities=activities, has_cover=bool(cover))
    else:
        content["flow"] = content.get("flow")
        flow = ensure_flow(content, activities=activities, cover_url=cover)
        # If pages were added/removed, prefer full rebuild when mismatch remains
        probe = {"content": {**content, "flow": flow, "pages": pages}, "activities": activities}
        report = validate_referential_integrity({**lesson, **probe, "content": probe["content"]})
        if not report["ok"] and any(
            i["code"] in ("page_not_in_flow", "flow_missing_page", "activity_not_in_flow", "flow_missing_activity")
            for i in report["issues"]
        ):
            flow = build_default_flow(pages=pages, activities=activities, has_cover=bool(cover))
    content["pages"] = pages
    content["flow"] = flow
    lesson["content"] = content
    lesson["flow"] = flow
    lesson["pages"] = pages
    return lesson


def invalidate_stale_audio(page: dict[str, Any], *, new_script: str) -> dict[str, Any]:
    """Keep audio file URL but clear timings when script no longer matches."""
    p = dict(page)
    script = canonical_arabic(new_script)
    p["recording_script_ar"] = script
    p["audio_script"] = script
    new_sha = script_sha256(script)
    old_sha = p.get("script_sha256")
    timings = p.get("word_timings")
    mismatched = False
    if old_sha and old_sha != new_sha:
        mismatched = True
    elif timings and isinstance(timings, list) and timings:
        import re

        ar_words = re.findall(r"[\u0600-\u06FF0-9]+", script)
        if ar_words and abs(len(ar_words) - len(timings)) > max(1, len(ar_words) // 5):
            mismatched = True
        else:
            # Word-set check: timing tokens must appear in the approved script
            script_norm = {re.sub(r"[\u064B-\u0652]", "", w) for w in ar_words}
            for t in timings:
                tw = re.sub(r"[\u064B-\u0652]", "", str((t or {}).get("text") or ""))
                if tw and tw not in script_norm:
                    mismatched = True
                    break
    if mismatched:
        p["word_timings"] = []
        p["alignment_status"] = "none"
        p["audio_approved"] = False
        p["audio_status"] = "needs_rerecord"
        p["timing_review_required"] = True
        p["script_sha256"] = new_sha
        # Keep audio URL for archival reference; hide playback until re-recorded/approved
        p["audio_playback_allowed"] = False
    else:
        p["script_sha256"] = new_sha
        if p.get("audio") or p.get("audio_url"):
            p["audio_playback_allowed"] = p.get("audio_playback_allowed", True)
    return p


def preserve_page_media(dst: dict[str, Any], src: dict[str, Any]) -> dict[str, Any]:
    out = dict(dst)
    # If destination already marked timings invalid, do not restore stale timings
    timings_cleared = out.get("timing_review_required") or out.get("alignment_status") == "none"
    for key in (
        "image",
        "image_url",
        "image_alt",
        "audio",
        "audio_url",
        "audio_clip_id",
        "word_timings",
        "alignment_status",
        "audio_status",
        "audio_approved",
        "script_sha256",
        "id",
    ):
        if key in ("word_timings", "alignment_status", "audio_approved", "audio_status", "script_sha256") and timings_cleared:
            continue
        if src.get(key) is not None and (out.get(key) is None or key == "id"):
            if key == "id":
                out["id"] = src.get("id")
            elif key not in out or out.get(key) in (None, "", []):
                out[key] = src.get(key)
            elif key in ("image", "image_url", "audio", "audio_url", "audio_clip_id"):
                # Always prefer original media file associations when repairing text
                if src.get(key):
                    out[key] = src.get(key)
    return out


KNOWN_DIACRITIC_FIXES = (
    # incorrect → correct (educational MSA)
    ("تُطيرُ", "تَطِيرُ"),
    ("كانتِ الفراشاتُ تُطيرُ", "كانتِ الفراشاتُ تَطِيرُ"),
)


def apply_known_arabic_fixes(text: str) -> str:
    t = text or ""
    for bad, good in KNOWN_DIACRITIC_FIXES:
        t = t.replace(bad, good)
    return t
