from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import (
    Announcement,
    GlobalRole,
    MembershipRole,
    Organisation,
    User,
)
from app.modules.registry import ModuleSpec, register_module

STAFF_ROLES = {
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.assistant,
}

VISIBLE_STATUS = "Published"


class AnnouncementBody(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    body: str = Field(min_length=1, max_length=5000)
    status: str = "Published"


class AnnouncementPatchBody(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    body: str | None = Field(default=None, min_length=1, max_length=5000)
    status: str | None = Field(default=None, max_length=32)


def _normalize_status(raw: str | None, *, default: str = VISIBLE_STATUS) -> str:
    value = (raw or default).strip()
    if value in (VISIBLE_STATUS, "Hidden"):
        return value
    if value == "Draft":
        return "Hidden"
    return default


def _out(a: Announcement, school_name: str | None = None) -> dict:
    status = a.status if a.status == VISIBLE_STATUS else "Hidden"
    return {
        "id": a.id,
        "organisation_id": a.organisation_id,
        "school_name": school_name,
        "title": a.title,
        "body": a.body,
        "author_name": a.author_name,
        "status": status,
        "created_at": a.created_at.isoformat() if a.created_at else None,
    }


async def _org_for_staff(db: AsyncSession, user: User, organisation_id: int | None) -> Organisation:
    if user.global_role == GlobalRole.platform_admin:
        if organisation_id is None:
            raise HTTPException(status_code=400, detail="organisation_id required")
        org = (
            await db.execute(select(Organisation).where(Organisation.id == organisation_id))
        ).scalar_one_or_none()
        if org is None:
            raise HTTPException(status_code=404, detail="Organisation not found")
        return org
    from app.services.assistant_access import require_assistant_scope
    from app.services.staff_org import resolve_staff_organisation_id

    oid = resolve_staff_organisation_id(user, organisation_id, STAFF_ROLES)
    org = (await db.execute(select(Organisation).where(Organisation.id == oid))).scalar_one_or_none()
    if org is None:
        raise HTTPException(status_code=404, detail="Organisation not found")
    await require_assistant_scope(db, user, org.id, "announcements")
    from app.core.management_access import school_approval_status
    from app.services.school_packages import require_school_module

    if school_approval_status(org) != "approved":
        raise HTTPException(status_code=403, detail="Admin approval is required before announcements")
    await require_school_module(db, org, "announcements")
    return org


async def _ensure_single_published(
    db: AsyncSession,
    *,
    org_id: int,
    excluding_id: int | None = None,
) -> None:
    stmt = select(Announcement).where(
        Announcement.organisation_id == org_id,
        Announcement.status == VISIBLE_STATUS,
    )
    if excluding_id is not None:
        stmt = stmt.where(Announcement.id != excluding_id)
    existing = (await db.execute(stmt.limit(1))).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="Hide the current shown announcement first — only one can be shown at a time",
        )


def register(router: APIRouter) -> None:
    @router.get("")
    async def list_school_announcements(
        organisation_id: int | None = None,
        limit: int = Query(50, ge=1, le=200),
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org = await _org_for_staff(db, user, organisation_id)
        rows = (
            await db.execute(
                select(Announcement)
                .where(Announcement.organisation_id == org.id)
                .order_by(Announcement.created_at.desc())
                .limit(limit)
            )
        ).scalars().all()
        return [_out(a, org.name) for a in rows]

    @router.get("/mine")
    async def parent_announcements(
        limit: int = Query(50, ge=1, le=200),
        channel: str | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        org_ids = {m.organisation_id for m in (user.memberships or [])}
        if not org_ids:
            return []
        rows = (
            await db.execute(
                select(Announcement, Organisation)
                .join(Organisation, Organisation.id == Announcement.organisation_id)
                .where(
                    Announcement.organisation_id.in_(org_ids),
                    Announcement.status == VISIBLE_STATUS,
                )
                .order_by(Announcement.created_at.desc())
                .limit(limit)
            )
        ).all()
        if (channel or "").strip().lower() == "mobile":
            from app.services.school_modules import school_module_open

            kept = []
            for announcement, org in rows:
                if await school_module_open(db, org, "mobile_app"):
                    kept.append((announcement, org))
            rows = kept
        return [_out(a, org.name) for a, org in rows]

    @router.post("", status_code=201)
    async def create_announcement(
        payload: AnnouncementBody,
        organisation_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        org = await _org_for_staff(db, user, organisation_id)
        status = _normalize_status(payload.status)
        if status == VISIBLE_STATUS:
            await _ensure_single_published(db, org_id=org.id)
        row = Announcement(
            organisation_id=org.id,
            title=payload.title.strip(),
            body=payload.body.strip(),
            author_name=user.full_name or user.email,
            status=status,
        )
        db.add(row)
        await db.commit()
        await db.refresh(row)
        return _out(row, org.name)

    @router.patch("/{announcement_id}")
    async def update_announcement(
        announcement_id: int,
        payload: AnnouncementPatchBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        row = (
            await db.execute(select(Announcement).where(Announcement.id == announcement_id))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Announcement not found")
        org = await _org_for_staff(db, user, row.organisation_id)
        data = payload.model_dump(exclude_unset=True)
        if "title" in data and data["title"] is not None:
            row.title = str(data["title"]).strip()
        if "body" in data and data["body"] is not None:
            row.body = str(data["body"]).strip()
        if "status" in data and data["status"] is not None:
            status = _normalize_status(data["status"], default=row.status or "Hidden")
            if status == VISIBLE_STATUS and row.status != VISIBLE_STATUS:
                await _ensure_single_published(db, org_id=org.id, excluding_id=row.id)
            row.status = status
        await db.commit()
        await db.refresh(row)
        return _out(row, org.name)

    @router.delete("/{announcement_id}")
    async def delete_announcement(
        announcement_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        row = (
            await db.execute(select(Announcement).where(Announcement.id == announcement_id))
        ).scalar_one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail="Announcement not found")
        await _org_for_staff(db, user, row.organisation_id)
        await db.delete(row)
        await db.commit()
        return {"ok": True}


register_module(
    ModuleSpec(
        code="announcements",
        name="Announcements",
        description="School updates for parents",
        default_enabled=True,
        register=register,
    )
)
