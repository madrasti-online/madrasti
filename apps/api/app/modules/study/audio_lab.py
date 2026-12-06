"""Arabic pronunciation test dataset + DeepInfra TTS lab + audio library helpers."""

from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.study import StudyAudioClip, StudyProviderUsage
from app.modules.study import providers as provider_clients
from app.modules.study.asset_library import persist_asset_bytes

_AUDIO_ROOT = Path(__file__).resolve().parents[3] / "uploads" / "study" / "audio_library"

ARABIC_LETTERS = list("أبتثجحخدذرزسشصضطظعغفقكلمنهوي")
# هـ displayed separately for clarity in UI
LETTER_DISPLAY = [*(ARABIC_LETTERS[:-3]), "هـ", "و", "ي"]

# Display glyph → letter NAME for TTS (never overwrite educational display text)
LETTER_NAMES_TTS: list[tuple[str, str]] = [
    ("أ", "أَلِف"),
    ("ب", "بَاء"),
    ("ت", "تَاء"),
    ("ث", "ثَاء"),
    ("ج", "جِيم"),
    ("ح", "حَاء"),
    ("خ", "خَاء"),
    ("د", "دَال"),
    ("ذ", "ذَال"),
    ("ر", "رَاء"),
    ("ز", "زَاي"),
    ("س", "سِين"),
    ("ش", "شِين"),
    ("ص", "صَاد"),
    ("ض", "ضَاد"),
    ("ط", "طَاء"),
    ("ظ", "ظَاء"),
    ("ع", "عَيْن"),
    ("غ", "غَيْن"),
    ("ف", "فَاء"),
    ("ق", "قَاف"),
    ("ك", "كَاف"),
    ("ل", "لَام"),
    ("م", "مِيم"),
    ("ن", "نُون"),
    ("هـ", "هَاء"),
    ("و", "وَاو"),
    ("ي", "يَاء"),
]


def _reuse_key(
    text_vocalised: str,
    *,
    voice: str | None,
    model: str | None,
    purpose: str | None,
    tts_input: str | None = None,
    context: str | None = None,
) -> str:
    blob = f"{text_vocalised}|{tts_input or text_vocalised}|{voice or ''}|{model or ''}|{purpose or ''}|{context or ''}"
    return hashlib.sha256(blob.encode("utf-8")).hexdigest()[:40]


def pronunciation_test_dataset() -> list[dict[str, Any]]:
    """Reusable Arabic TTS evaluation samples — no paid generation until admin approves."""
    cats: list[dict[str, Any]] = []

    # A — letter NAMES (display glyph vs TTS name input)
    cats.append(
        {
            "id": "A",
            "title": "أسماء الحروف",
            "items": [
                {
                    "id": f"A-name-{i}",
                    "label": f"اسم الحرف {disp}",
                    "display_text": disp,
                    "text_vocalised": name,
                    "tts_input": name,
                    "purpose": "letter",
                    "pronunciation_type": "letter_name",
                    "note": "display_vs_tts_input",
                }
                for i, (disp, name) in enumerate(LETTER_NAMES_TTS)
            ]
            + [
                {
                    "id": f"A-sound-{i}",
                    "label": f"صوت الحرف {disp}",
                    "display_text": disp,
                    "text_vocalised": disp if disp != "هـ" else "ه",
                    "tts_input": disp if disp != "هـ" else "ه",
                    "purpose": "letter",
                    "pronunciation_type": "phonetic_sound",
                    "note": "phonetic_sound",
                }
                for i, (disp, _name) in enumerate(LETTER_NAMES_TTS)
            ],
        }
    )

    # B — short vowels
    short_examples = ["بَ", "بِ", "بُ", "تَ", "تِ", "تُ", "حَ", "حِ", "حُ", "عَ", "عِ", "عُ", "قَ", "قِ", "قُ", "ضَ", "ضِ", "ضُ"]
    # Expand all 28 letters × 3 vowels for lab completeness
    short_all = []
    for ch in ARABIC_LETTERS:
        for mark, label in (("َ", "فتحة"), ("ِ", "كسرة"), ("ُ", "ضمة")):
            short_all.append(f"{ch}{mark}")
    cats.append(
        {
            "id": "B",
            "title": "الحركات القصيرة",
            "items": [
                {"id": f"B-{i}", "label": t, "text_vocalised": t, "purpose": "letter"}
                for i, t in enumerate(short_all)
            ],
            "preview_examples": short_examples,
        }
    )

    # C — sukoon
    sukoon = ["أَبْ", "أَتْ", "أَحْ", "أَخْ", "أَعْ", "أَقْ", "يَكْتُبُ", "يَذْهَبُ", "مَدْرَسَةٌ"]
    cats.append(
        {
            "id": "C",
            "title": "السكون",
            "items": [{"id": f"C-{i}", "label": t, "text_vocalised": t, "purpose": "letter"} for i, t in enumerate(sukoon)],
        }
    )

    # D — shadda
    shadda = ["عَلِمَ", "عَلَّمَ", "دَرَسَ", "دَرَّسَ", "كَسَرَ", "كَسَّرَ", "مُعَلِّمٌ", "سَيَّارَةٌ", "الشَّمْسُ"]
    cats.append(
        {
            "id": "D",
            "title": "الشدة",
            "items": [{"id": f"D-{i}", "label": t, "text_vocalised": t, "purpose": "morphology"} for i, t in enumerate(shadda)],
        }
    )

    # E — long vowels
    longv = ["بَا", "بِي", "بُو", "تَا", "تِي", "تُو", "قَا", "قِي", "قُو", "بَابٌ", "فِيلٌ", "نُورٌ", "كِتَابٌ", "عُصْفُورٌ"]
    cats.append(
        {
            "id": "E",
            "title": "المدود",
            "items": [{"id": f"E-{i}", "label": t, "text_vocalised": t, "purpose": "letter"} for i, t in enumerate(longv)],
        }
    )

    # F — tanween
    tanween = [
        "كِتَابٌ",
        "كِتَابًا",
        "كِتَابٍ",
        "قَلَمٌ",
        "قَلَمًا",
        "قَلَمٍ",
        "طَالِبٌ",
        "طَالِبًا",
        "طَالِبٍ",
    ]
    cats.append(
        {
            "id": "F",
            "title": "التنوين",
            "items": [
                {
                    "id": f"F-{i}",
                    "label": t,
                    "text_vocalised": t,
                    "purpose": "grammar",
                    "note": "test_connected_and_stopping",
                }
                for i, t in enumerate(tanween)
            ],
        }
    )

    # G — articulation pairs
    pairs = [
        ("سَارَ", "صَارَ"),
        ("تِينٌ", "طِينٌ"),
        ("قَلْبٌ", "كَلْبٌ"),
        ("حَالٌ", "هَالَ"),
        ("ذَلَّ", "ظَلَّ"),
        ("عَالَمٌ", "آلَامٌ"),
    ]
    items_g = []
    for i, (a, b) in enumerate(pairs):
        items_g.append({"id": f"G-{i}a", "label": a, "text_vocalised": a, "purpose": "letter"})
        items_g.append({"id": f"G-{i}b", "label": b, "text_vocalised": b, "purpose": "letter"})
    cats.append({"id": "G", "title": "مخارج الحروف المتشابهة", "items": items_g})

    # H — grammar
    grammar = [
        ("المرفوع", "جَاءَ الطَّالِبُ إِلَى الْمَدْرَسَةِ."),
        ("المنصوب", "رَأَيْتُ الطَّالِبَ فِي الصَّفِّ."),
        ("المجرور", "سَلَّمْتُ عَلَى الطَّالِبِ صَبَاحًا."),
        ("الجملة الاسمية", "الْكِتَابُ مُفِيدٌ لِلطَّالِبِ."),
        ("الجملة الفعلية", "قَرَأَ الطَّالِبُ الْكِتَابَ بِاهْتِمَامٍ."),
        ("إن وأخواتها", "إِنَّ الطَّالِبَ مُجْتَهِدٌ."),
        ("كان وأخواتها", "كَانَ الطَّالِبُ مُجْتَهِدًا."),
    ]
    cats.append(
        {
            "id": "H",
            "title": "النحو والإعراب",
            "items": [
                {"id": f"H-{i}", "label": lab, "text_vocalised": txt, "purpose": "grammar"}
                for i, (lab, txt) in enumerate(grammar)
            ],
        }
    )

    # I — morphology
    morph = [
        "كَتَبَ",
        "يَكْتُبُ",
        "اُكْتُبْ",
        "ذَهَبَ",
        "يَذْهَبُ",
        "اِذْهَبْ",
        "قَرَأَ",
        "يَقْرَأُ",
        "اِقْرَأْ",
        "عَلِمَ",
        "يَعْلَمُ",
        "اِعْلَمْ",
        "كَتَبَ",
        "كُتِبَ",
        "عَلِمَ",
        "عَلَّمَ",
        "تَعَلَّمَ",
    ]
    cats.append(
        {
            "id": "I",
            "title": "الصرف",
            "items": [{"id": f"I-{i}", "label": t, "text_vocalised": t, "purpose": "morphology"} for i, t in enumerate(morph)],
        }
    )

    # J — vocabulary
    vocab = [
        "تُفَّاحَةٌ",
        "مَوْزَةٌ",
        "بُرْتُقَالَةٌ",
        "مَدْرَسَةٌ",
        "حَدِيقَةٌ",
        "مُعَلِّمَةٌ",
        "مَكْتَبَةٌ",
        "عُصْفُورٌ",
        "فَرَاشَةٌ",
        "سُلَحْفَاةٌ",
    ]
    cats.append(
        {
            "id": "J",
            "title": "المفردات التعليمية",
            "items": [{"id": f"J-{i}", "label": t, "text_vocalised": t, "purpose": "vocab"} for i, t in enumerate(vocab)],
        }
    )

    # K — story (lab sample + actual existing demo lesson narration texts — no new stories)
    story = (
        "فِي صَبَاحٍ جَمِيلٍ، ذَهَبَ عُمَرُ وَلَيَانُ إِلَى الْحَدِيقَةِ. "
        "شَاهَدَا الْأَزْهَارَ الْمُلَوَّنَةَ، وَاسْتَمَعَا إِلَى أَصْوَاتِ الْعَصَافِيرِ. "
        "سَقَى عُمَرُ النَّبَاتَاتِ، وَجَمَعَتْ لَيَانُ الْأَوْرَاقَ الْمُتَسَاقِطَةَ. "
        "ثُمَّ عَادَا إِلَى الْمَنْزِلِ سَعِيدَيْنِ."
    )
    demo_story_pages = [
        (
            "L1-p1",
            "رحلة إلى الحديقة — صفحة 1",
            "ذهبَ الأطفالُ إلى الحديقةِ في صباحٍ جميلٍ. رأَوا الأشجارَ العاليةَ والزهورَ الملوّنةَ. كانتِ الفراشاتُ تُطيرُ بين الأزهارِ وتلعبُ في الهواءِ.",
        ),
        (
            "L1-p2",
            "رحلة إلى الحديقة — صفحة 2",
            "جلسَ الأطفالُ تحتَ شجرةٍ كبيرةٍ وأكلوا طعامَهُم. ضحكوا ولعبوا معاً. ثم عادوا إلى البيتِ سعداءَ بعدَ يومٍ جميلٍ.",
        ),
        (
            "L4-p1",
            "نموذج القصة المرجعي",
            "زَرَعَ عُمَرُ بَذْرَةً، ثُمَّ سَقَاهَا، فَنَمَتْ شَجَرَةٌ.",
        ),
    ]
    cats.append(
        {
            "id": "K",
            "title": "سرد القصص",
            "items": [
                {
                    "id": "K-1",
                    "label": "عيّنة مختبر السرد",
                    "text_vocalised": story,
                    "tts_input": story,
                    "display_text": story,
                    "purpose": "story",
                    "note": "natural_narration_child_speed",
                },
                *[
                    {
                        "id": f"K-demo-{sid}",
                        "label": lab,
                        "text_vocalised": txt,
                        "tts_input": txt,
                        "display_text": txt,
                        "purpose": "story",
                        "note": "existing_demo_lesson_text",
                    }
                    for sid, lab, txt in demo_story_pages
                ],
            ],
        }
    )
    return cats


EVAL_CRITERIA = [
    "صحة مخارج الحروف",
    "صحة الحركات",
    "صحة التشكيل",
    "صحة الشدة والسكون",
    "صحة التنوين",
    "صحة الإعراب",
    "صحة المدود",
    "صحة الوصل والوقف",
    "وضوح الصوت",
    "سرعة القراءة",
    "جودة الصوت الطبيعية",
    "ملاءمة الصوت للأطفال",
]

APPROVAL_CATEGORIES = [
    "سرد القصص",
    "قراءة النصوص",
    "المفردات",
    "الحروف والحركات",
    "النحو والإعراب",
    "الصرف",
    "الإملاء",
    "المحادثة",
]

AUDIO_LIBRARY_CATEGORIES = [
    "أسماء الحروف",
    "أصوات الحروف",
    "الحركات والتشكيل",
    "مخارج الحروف",
    "المفردات",
    "الكلمات والمفردات",
    "الجمل التعليمية",
    "القصص",
    "القراءة",
    "النحو والإعراب",
    "الصرف",
    "الإملاء",
    "المحادثة",
    "المؤثرات الصوتية",
]


def _public_audio_url(rel: str) -> str:
    base = (settings.api_public_url or "").rstrip("/")
    return f"{base}/uploads/study/{rel.lstrip('/')}"


async def find_reusable_audio(
    db: AsyncSession,
    *,
    text_vocalised: str,
    voice_id: str | None,
    model: str | None,
    purpose: str | None,
) -> StudyAudioClip | None:
    key = _reuse_key(text_vocalised, voice=voice_id, model=model, purpose=purpose)
    row = (
        await db.execute(
            select(StudyAudioClip).where(
                StudyAudioClip.reuse_key == key,
                StudyAudioClip.status == "approved",
            )
        )
    ).scalar_one_or_none()
    return row


async def persist_audio_clip(
    db: AsyncSession,
    *,
    audio_bytes: bytes,
    title_ar: str,
    text_raw: str,
    text_vocalised: str,
    category: str,
    purpose: str | None,
    provider: str,
    model: str | None,
    voice_id: str | None,
    settings_obj: dict[str, Any] | None,
    mime_type: str,
    ext: str,
    cost_usd: float | None,
    user_id: int | None,
    status: str = "pending",
    duration_ms: int | None = None,
    meta: dict[str, Any] | None = None,
    display_text: str | None = None,
    tts_input: str | None = None,
    pronunciation_type: str | None = None,
    pronunciation_context: str | None = None,
) -> StudyAudioClip:
    tts = (tts_input or text_vocalised or "").strip()
    reuse = _reuse_key(
        text_vocalised,
        voice=voice_id,
        model=model,
        purpose=purpose,
        tts_input=tts,
        context=pronunciation_context,
    )
    existing = (
        await db.execute(
            select(StudyAudioClip).where(
                StudyAudioClip.reuse_key == reuse,
                StudyAudioClip.status.in_(("pending", "review", "approved")),
            )
        )
    ).scalar_one_or_none()
    if existing and existing.status == "approved":
        existing.usage_count = int(existing.usage_count or 0) + 1
        await db.flush()
        return existing

    _AUDIO_ROOT.mkdir(parents=True, exist_ok=True)
    uid = uuid.uuid4().hex[:16]
    fname = f"{uid}{ext}"
    path = _AUDIO_ROOT / fname
    path.write_bytes(audio_bytes)
    rel = f"audio_library/{fname}"
    row = StudyAudioClip(
        audio_uid=f"aud_{uid}",
        title_ar=title_ar,
        text_raw=text_raw,
        text_vocalised=text_vocalised,
        display_text=display_text or text_raw,
        tts_input=tts,
        pronunciation_type=pronunciation_type,
        pronunciation_context=pronunciation_context or "isolated",
        reuse_key=reuse,
        category=category,
        purpose=purpose,
        language="ar",
        provider=provider,
        model=model,
        voice_id=voice_id,
        settings_json=json.dumps(settings_obj or {}, ensure_ascii=False),
        file_path=str(path),
        public_url=_public_audio_url(rel),
        mime_type=mime_type,
        duration_ms=duration_ms,
        generation_cost_usd=cost_usd,
        status=status,
        meta_json=json.dumps(meta or {}, ensure_ascii=False),
        created_by_user_id=user_id,
    )
    db.add(row)
    await db.flush()
    return row


def clip_out(row: StudyAudioClip) -> dict[str, Any]:
    def _j(raw: str | None):
        if not raw:
            return None
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return None

    return {
        "id": row.id,
        "audio_uid": row.audio_uid,
        "title_ar": row.title_ar,
        "text_raw": row.text_raw,
        "text_vocalised": row.text_vocalised,
        "display_text": getattr(row, "display_text", None) or row.text_raw,
        "tts_input": getattr(row, "tts_input", None) or row.text_vocalised,
        "pronunciation_type": getattr(row, "pronunciation_type", None),
        "pronunciation_context": getattr(row, "pronunciation_context", None),
        "reuse_key": row.reuse_key,
        "category": row.category,
        "purpose": row.purpose,
        "language": row.language,
        "provider": row.provider,
        "model": row.model,
        "voice_id": row.voice_id,
        "settings": _j(row.settings_json),
        "public_url": row.public_url,
        "mime_type": row.mime_type,
        "duration_ms": row.duration_ms,
        "generation_cost_usd": float(row.generation_cost_usd) if row.generation_cost_usd is not None else None,
        "status": row.status,
        "evaluation": _j(row.evaluation_json),
        "reviewer_notes": row.reviewer_notes,
        "approved_categories": _j(row.approved_categories_json) or [],
        "word_timings": _j(getattr(row, "word_timings_json", None)),
        "alignment_status": getattr(row, "alignment_status", None) or "none",
        "version": row.version,
        "usage_count": row.usage_count,
        "created_at": row.created_at.isoformat() if row.created_at else None,
        "approved_at": row.approved_at.isoformat() if row.approved_at else None,
    }


async def log_usage(
    db: AsyncSession,
    *,
    provider: str,
    operation: str,
    cost_usd: float,
    meta: dict[str, Any] | None = None,
    user_id: int | None = None,
    model: str | None = None,
) -> None:
    db.add(
        StudyProviderUsage(
            provider=provider,
            operation=operation,
            model=model,
            cost_usd=cost_usd,
            meta_json=json.dumps(meta or {}, ensure_ascii=False),
            created_by_user_id=user_id,
        )
    )


async def generate_lab_audio(
    db: AsyncSession,
    *,
    text_vocalised: str,
    title_ar: str,
    category: str,
    purpose: str | None,
    user_id: int | None,
    model: str | None = None,
    voice_id: str | None = None,
    output_format: str | None = None,
    exaggeration: float | None = None,
    cfg: float | None = None,
    temperature: float | None = None,
    force_new: bool = False,
    display_text: str | None = None,
    tts_input: str | None = None,
    pronunciation_type: str | None = None,
    pronunciation_context: str | None = None,
) -> dict[str, Any]:
    # Educational display/vocalised text stay intact; only tts_input is sent to the provider.
    # IMPORTANT: keep diacritics (تشكيل) — never strip tashkeel before TTS.
    tts = (tts_input or text_vocalised or "").strip()
    provider = (getattr(settings, "study_tts_provider", None) or "deepinfra").strip().lower()
    if provider == "elevenlabs" and not settings.study_elevenlabs_tts_enabled:
        provider = "deepinfra"
    if provider == "deepinfra" and not settings.study_deepinfra_tts_enabled and settings.study_elevenlabs_tts_enabled:
        provider = "elevenlabs"

    active_voice = (
        voice_id
        or (settings.study_elevenlabs_tts_voice_id if provider == "elevenlabs" else settings.study_deepinfra_tts_voice_id)
    )
    active_model = (
        model
        or (settings.study_elevenlabs_tts_model if provider == "elevenlabs" else settings.study_deepinfra_tts_model)
    )

    if not force_new:
        reused = await find_reusable_audio(
            db,
            text_vocalised=text_vocalised,
            voice_id=active_voice,
            model=active_model,
            purpose=purpose,
        )
        if reused:
            return {"reused": True, "clip": clip_out(reused), "estimate_usd": 0.0}

    if provider == "elevenlabs":
        estimate = provider_clients.estimate_elevenlabs_tts_cost_usd(tts, active_model)
        result = await provider_clients.elevenlabs_tts_generate(
            text=tts,
            model=active_model,
            voice_id=active_voice,
            output_format=output_format,
            require_enabled=True,
        )
        provider_name = "elevenlabs"
        settings_obj = {
            "output_format": output_format or settings.study_elevenlabs_tts_output_format,
            "voice_name": settings.study_elevenlabs_tts_voice_name,
            "keeps_tashkeel": True,
        }
    else:
        estimate = provider_clients.estimate_deepinfra_tts_cost_usd(tts)
        result = await provider_clients.deepinfra_tts_generate(
            text=tts,
            model=model,
            voice_id=voice_id,
            output_format=output_format,
            exaggeration=exaggeration,
            cfg=cfg,
            temperature=temperature,
        )
        provider_name = "deepinfra"
        settings_obj = {
            "language_code": result.get("language_code") or result.get("language_id"),
            "output_format": output_format or settings.study_deepinfra_tts_output_format,
            "exaggeration": exaggeration,
            "cfg": cfg,
            "temperature": temperature,
            "keeps_tashkeel": True,
        }

    clip = await persist_audio_clip(
        db,
        audio_bytes=result["audio_bytes"],
        title_ar=title_ar,
        text_raw=display_text or text_vocalised,
        text_vocalised=text_vocalised,
        display_text=display_text or text_vocalised,
        tts_input=tts,
        pronunciation_type=pronunciation_type,
        pronunciation_context=pronunciation_context,
        category=category,
        purpose=purpose,
        provider=provider_name,
        model=result["model"],
        voice_id=active_voice,
        settings_obj=settings_obj,
        mime_type=result["mime_type"],
        ext=result["ext"],
        cost_usd=float(result["actual_cost_usd"]),
        user_id=user_id,
        status="pending",
        meta=result.get("meta"),
    )
    await log_usage(
        db,
        provider=provider_name,
        operation="tts",
        cost_usd=float(result["actual_cost_usd"]),
        meta={"audio_uid": clip.audio_uid, "chars": result["chars"], "model": result["model"]},
        user_id=user_id,
        model=result["model"],
    )
    await db.commit()
    await db.refresh(clip)
    return {
        "reused": False,
        "clip": clip_out(clip),
        "estimate_usd": estimate,
        "actual_cost_usd": float(result["actual_cost_usd"]),
        "chars": result["chars"],
        "provider": provider_name,
    }


async def align_clip_with_deepgram(
    db: AsyncSession,
    clip: StudyAudioClip,
    *,
    original_text: str | None = None,
) -> dict[str, Any]:
    """Run Deepgram on stored narration and permanently save word timings.

    Does not invent timings. Failed alignment is flagged for review.
    """
    from app.modules.study.word_align import align_words_to_original

    path = Path(clip.file_path)
    if not path.is_file():
        # try relative under uploads/study
        alt = _AUDIO_ROOT.parent / Path(clip.public_url.split("/uploads/study/")[-1])
        path = alt if alt.is_file() else path
    if not path.is_file():
        raise RuntimeError(f"audio file missing: {clip.file_path}")
    audio_bytes = path.read_bytes()
    mime = clip.mime_type or "audio/mpeg"
    dg = await provider_clients.deepgram_transcribe_arabic(audio_bytes, mime_type=mime)
    source_text = (original_text or clip.text_vocalised or clip.display_text or clip.text_raw or "").strip()
    aligned = align_words_to_original(original_text=source_text, deepgram_words=dg.get("words") or [])
    clip.word_timings_json = json.dumps(
        {
            "words": aligned.get("words") or [],
            "alignment": {
                "status": aligned.get("status"),
                "note": aligned.get("note"),
                "coverage": aligned.get("coverage"),
                "unmatched_original": aligned.get("unmatched_original"),
                "unmatched_recognised": aligned.get("unmatched_recognised"),
                "original_word_count": aligned.get("original_word_count"),
                "deepgram_word_count": aligned.get("deepgram_word_count"),
                "transcript": dg.get("transcript"),
                "model": dg.get("model"),
            },
        },
        ensure_ascii=False,
    )
    clip.alignment_status = str(aligned.get("status") or "failed")
    if dg.get("duration") is not None and not clip.duration_ms:
        try:
            clip.duration_ms = int(float(dg["duration"]) * 1000)
        except (TypeError, ValueError):
            pass
    meta = {}
    try:
        meta = json.loads(clip.meta_json or "{}")
    except json.JSONDecodeError:
        meta = {}
    meta["alignment"] = aligned.get("note")
    meta["deepgram_align_model"] = dg.get("model")
    clip.meta_json = json.dumps(meta, ensure_ascii=False)
    await db.flush()
    return {"clip": clip_out(clip), "alignment": aligned, "deepgram": {"transcript": dg.get("transcript"), "words": dg.get("words")}}


def normalize_ar_for_match(text: str) -> list[str]:
    """Strip diacritics for word matching only — keep original vocalised text separate."""
    import re

    t = text or ""
    t = re.sub(r"[\u064B-\u0652\u0670\u0640]", "", t)
    t = t.replace("أ", "ا").replace("إ", "ا").replace("آ", "ا").replace("ة", "ه")
    parts = re.findall(r"[\u0600-\u06FF]+", t)
    return [p for p in parts if p]


def compare_expected_recognised(*, expected_vocalised: str, transcript: str) -> dict[str, Any]:
    expected = normalize_ar_for_match(expected_vocalised)
    got = normalize_ar_for_match(transcript)
    exp_set = set(expected)
    got_set = set(got)
    matching = [w for w in expected if w in got_set]
    missing = [w for w in expected if w not in got_set]
    additional = [w for w in got if w not in exp_set]
    # order-sensitive substitution approx
    substituted = []
    for i, w in enumerate(expected):
        if i < len(got) and got[i] != w and got[i] not in exp_set:
            substituted.append({"expected": w, "got": got[i]})
    return {
        "label": "تطابق الكلمات المقروءة",
        "not_pronunciation_accuracy": True,
        "expected_words": expected,
        "recognised_words": got,
        "matching": matching,
        "missing": missing,
        "additional": additional,
        "substituted": substituted,
        "messages": {
            "ok": "أحسنت!",
            "retry": "حاول مرة أخرى.",
            "listen": "استمع إلى الكلمة ثم أعد قراءتها.",
            "unclear": "لم يتم التعرّف على هذه الكلمة بوضوح.",
            "compare": "استمع إلى تسجيلك وقارنه بالصوت الصحيح.",
        },
    }
