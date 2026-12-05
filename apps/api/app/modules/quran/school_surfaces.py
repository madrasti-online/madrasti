"""School / teacher Quran surfaces — library browse + ayah-range homework."""

from __future__ import annotations

import json
from datetime import date, datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import GlobalRole, MembershipRole, User
from app.models.academic import ClassGroup, Enrollment, StudentProfile
from app.models.learning import AppNotification
from app.models.quran import QuranAssignment, QuranReciter
from app.modules.quran import library as library_mod
from app.modules.quran.access import require_school_quran_access, school_role_for
from app.modules.quran.crypto import redact_text


class QuranHomeworkIn(BaseModel):
    organisation_id: int | None = None
    class_group_id: int
    title: str = Field(min_length=1, max_length=200)
    instructions: str | None = None
    chapter_number: int = Field(ge=1, le=114)
    ayah_from: int = Field(ge=1)
    ayah_to: int = Field(ge=1)
    reciter_id: int | None = None
    mode: str = "listening"  # listening | sync_memorisation
    status: str = "Draft"  # Draft | Published
    due_on: date | None = None
    student_ids: list[int] | None = None


def _assignment_out(row: QuranAssignment) -> dict[str, Any]:
    return {
        "id": row.id,
        "organisation_id": row.organisation_id,
        "class_group_id": row.class_group_id,
        "title": row.title,
        "instructions": row.instructions,
        "chapter_number": row.chapter_number,
        "ayah_from": row.ayah_from,
        "ayah_to": row.ayah_to,
        "reciter_id": row.reciter_id,
        "mode": row.mode,
        "status": row.status,
        "due_on": row.due_on.isoformat() if row.due_on else None,
        "audience_json": json.loads(row.audience_json) if row.audience_json else None,
        "created_by_user_id": row.created_by_user_id,
        "created_at": row.created_at.isoformat() if row.created_at else None,
    }


def register_school_routes(router: APIRouter) -> None:
    @router.get("/school/status")
    async def school_status(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        org, status = await require_school_quran_access(
            db=db, user=user, organisation_id=organisation_id, allow_locked_status=True
        )
        lib = await library_mod.library_stats(db)
        assignments = await db.scalar(
            select(func.count())
            .select_from(QuranAssignment)
            .where(QuranAssignment.organisation_id == org.id)
        ) or 0
        return {
            **status,
            "organisation_id": org.id,
            "organisation_name": org.name,
            "library": lib,
            "assignments": int(assignments),
            "role": str(school_role_for(user, org.id) or (user.global_role if user.global_role else "")),
        }

    @router.get("/school/chapters")
    async def school_chapters(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_school_quran_access(db=db, user=user, organisation_id=organisation_id)
        chapters = await library_mod.list_chapters(db)
        return {"chapters": chapters, "count": len(chapters)}

    @router.get("/school/chapters/{chapter_number}")
    async def school_chapter(
        chapter_number: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_school_quran_access(db=db, user=user, organisation_id=organisation_id)
        chapter = await library_mod.get_chapter(db, chapter_number)
        if not chapter:
            raise HTTPException(status_code=404, detail="Chapter not in library — ask platform admin to sync")
        return {"chapter": chapter}

    @router.get("/school/reciters")
    async def school_reciters(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        await require_school_quran_access(db=db, user=user, organisation_id=organisation_id)
        rows = (
            await db.execute(
                select(QuranReciter)
                .where(
                    (QuranReciter.enabled_listening.is_(True))
                    | (QuranReciter.enabled_sync_memorisation.is_(True))
                )
                .order_by(QuranReciter.enabled_sync_memorisation.desc(), QuranReciter.name_en)
            )
        ).scalars().all()
        return {
            "reciters": [
                {
                    "id": r.id,
                    "name_en": r.name_en,
                    "name_ar": r.name_ar,
                    "enabled_listening": r.enabled_listening,
                    "enabled_sync_memorisation": r.enabled_sync_memorisation,
                }
                for r in rows
            ]
        }

    @router.post("/school/homework")
    async def create_homework(
        body: QuranHomeworkIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        org, _ = await require_school_quran_access(db=db, user=user, organisation_id=body.organisation_id)
        role = school_role_for(user, org.id)
        if user.global_role != GlobalRole.platform_admin and role not in (
            MembershipRole.school_admin,
            MembershipRole.school_manager,
            MembershipRole.teacher,
        ):
            raise HTTPException(status_code=403, detail="Not allowed to create Quran homework")

        if body.ayah_to < body.ayah_from:
            raise HTTPException(status_code=400, detail="ayah_to must be >= ayah_from")
        chapter = await library_mod.get_chapter(db, body.chapter_number)
        if not chapter:
            raise HTTPException(status_code=400, detail="Chapter not in local library")
        verses_count = int(chapter.get("verses_count") or 0)
        if body.ayah_from < 1 or body.ayah_to > verses_count:
            raise HTTPException(
                status_code=400,
                detail=f"Ayah range must be within 1–{verses_count} for this Surah",
            )

        cg = await db.get(ClassGroup, body.class_group_id)
        if not cg or cg.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Class not found")

        mode = (body.mode or "listening").strip().lower()
        if mode not in ("listening", "sync_memorisation"):
            raise HTTPException(status_code=400, detail="mode must be listening or sync_memorisation")
        if body.reciter_id:
            rec = await db.get(QuranReciter, body.reciter_id)
            if not rec:
                raise HTTPException(status_code=400, detail="Reciter not found")
            if mode == "sync_memorisation" and not rec.enabled_sync_memorisation:
                raise HTTPException(
                    status_code=400,
                    detail="Reciter is not enabled for sync memorisation (needs 100%/114 coverage)",
                )
            if mode == "listening" and not (rec.enabled_listening or rec.enabled_sync_memorisation):
                raise HTTPException(status_code=400, detail="Reciter is not enabled for listening")

        status = body.status if body.status in ("Draft", "Published") else "Draft"
        audience = body.student_ids if body.student_ids else None
        row = QuranAssignment(
            organisation_id=org.id,
            class_group_id=body.class_group_id,
            title=body.title.strip(),
            instructions=(body.instructions or "").strip() or None,
            chapter_number=body.chapter_number,
            ayah_from=body.ayah_from,
            ayah_to=body.ayah_to,
            reciter_id=body.reciter_id,
            mode=mode,
            status=status,
            due_on=body.due_on,
            audience_json=json.dumps(audience, ensure_ascii=False) if audience is not None else None,
            created_by_user_id=user.id,
        )
        db.add(row)
        await db.flush()

        notified = 0
        if status == "Published":
            notified = await _notify_assignment(db, row, audience)

        await db.commit()
        out = _assignment_out(row)
        out["notifications"] = notified
        return out

    @router.get("/school/homework")
    async def list_homework(
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        org, _ = await require_school_quran_access(
            db=db, user=user, organisation_id=organisation_id, allow_locked_status=True
        )
        rows = (
            await db.execute(
                select(QuranAssignment)
                .where(QuranAssignment.organisation_id == org.id)
                .order_by(QuranAssignment.id.desc())
                .limit(200)
            )
        ).scalars().all()
        return {"assignments": [_assignment_out(r) for r in rows]}

    @router.get("/school/homework/{assignment_id}")
    async def get_homework(
        assignment_id: int,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict[str, Any]:
        org, _ = await require_school_quran_access(db=db, user=user, organisation_id=organisation_id)
        row = await db.get(QuranAssignment, assignment_id)
        if not row or row.organisation_id != org.id:
            raise HTTPException(status_code=404, detail="Assignment not found")
        chapter = await library_mod.get_chapter(db, row.chapter_number)
        verses = []
        if chapter:
            for v in chapter.get("verses") or []:
                n = int(v.get("verse_number") or 0)
                if row.ayah_from <= n <= row.ayah_to:
                    verses.append(v)
        return {"assignment": _assignment_out(row), "verses": verses}


async def _notify_assignment(
    db: AsyncSession,
    row: QuranAssignment,
    audience: list[int] | None,
) -> int:
    student_ids = audience
    if not student_ids:
        student_ids = list(
            (
                await db.execute(
                    select(Enrollment.student_id).where(
                        Enrollment.class_group_id == row.class_group_id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalars().all()
        )
    if not student_ids:
        return 0
    profiles = (
        await db.execute(select(StudentProfile).where(StudentProfile.id.in_(student_ids)))
    ).scalars().all()
    body = (
        f"{row.title} — Surah {row.chapter_number}, ayah {row.ayah_from}–{row.ayah_to}"
    )[:500]
    notified = 0
    for sp in profiles:
        targets: list[int] = []
        if sp.user_id:
            targets.append(int(sp.user_id))
        if sp.guardian_email:
            gu = (
                await db.execute(
                    select(User).where(func.lower(User.email) == sp.guardian_email.lower())
                )
            ).scalar_one_or_none()
            if gu:
                targets.append(int(gu.id))
        for uid in set(targets):
            db.add(
                AppNotification(
                    user_id=uid,
                    title="واجب قرآن جديد",
                    body=body,
                    kind="quran_homework",
                )
            )
            notified += 1
    return notified
