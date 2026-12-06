"""Family tools: richer "My schools" for parents and school clubs & activities with child registration.

Kept in its own module so it only depends on stable models (no changes to the large ops module)."""

from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import Date, DateTime, ForeignKey, Integer, Numeric, String, Text, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import settings
from app.core.deps import get_current_user
from app.core.management_access import management_open, require_management
from app.db.base import Base
from app.db.session import get_db
from app.models import AppNotification, Membership, MembershipRole, Organisation, StudentProfile, User
from app.modules.registry import ModuleSpec, register_module
from app.services.email import send_email as dispatch_email

MANAGE_ROLES = (MembershipRole.school_admin, MembershipRole.school_manager)
STAFF_ROLES = (
    MembershipRole.school_admin,
    MembershipRole.school_manager,
    MembershipRole.teacher,
    MembershipRole.assistant,
    MembershipRole.accountant,
)
STATUSES = ("Pending", "Confirmed", "Waitlist", "Declined", "Cancelled")
CATEGORIES = ("club", "activity", "sport", "trip", "other")


# --------------------------------------------------------------------------------------
# Models
# --------------------------------------------------------------------------------------
class SchoolActivity(Base):
    """A club, activity, sport or trip a school offers that parents can register their child for."""

    __tablename__ = "school_activities"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    organisation_id: Mapped[int] = mapped_column(ForeignKey("organisations.id"), index=True)
    title: Mapped[str] = mapped_column(String(200))
    title_ar: Mapped[str | None] = mapped_column(String(200), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    description_ar: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(24), default="club")
    schedule: Mapped[str | None] = mapped_column(String(300), nullable=True)
    location: Mapped[str | None] = mapped_column(String(300), nullable=True)
    starts_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    ends_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    capacity: Mapped[int | None] = mapped_column(Integer, nullable=True)
    min_age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    max_age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="open")  # open | closed
    created_by_user_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ActivityRegistration(Base):
    __tablename__ = "school_activity_registrations"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    activity_id: Mapped[int] = mapped_column(ForeignKey("school_activities.id"), index=True)
    parent_user_id: Mapped[int] = mapped_column(Integer, index=True)
    student_profile_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    student_name: Mapped[str] = mapped_column(String(200))
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    response_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="Pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


# --------------------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------------------
class ActivityIn(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    title_ar: str | None = Field(default=None, max_length=200)
    description: str | None = None
    description_ar: str | None = None
    category: str = "club"
    schedule: str | None = Field(default=None, max_length=300)
    location: str | None = Field(default=None, max_length=300)
    starts_on: date | None = None
    ends_on: date | None = None
    deadline: date | None = None
    price: Decimal | None = None
    capacity: int | None = Field(default=None, ge=1, le=10000)
    min_age: int | None = Field(default=None, ge=0, le=99)
    max_age: int | None = Field(default=None, ge=0, le=99)
    status: str = "open"


class ActivityPatch(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    title_ar: str | None = None
    description: str | None = None
    description_ar: str | None = None
    category: str | None = None
    schedule: str | None = None
    location: str | None = None
    starts_on: date | None = None
    ends_on: date | None = None
    deadline: date | None = None
    price: Decimal | None = None
    capacity: int | None = Field(default=None, ge=1, le=10000)
    min_age: int | None = Field(default=None, ge=0, le=99)
    max_age: int | None = Field(default=None, ge=0, le=99)
    status: str | None = None


class RegisterBody(BaseModel):
    student_profile_id: int
    note: str | None = Field(default=None, max_length=1000)


class RegistrationPatch(BaseModel):
    status: str
    note: str | None = Field(default=None, max_length=1000)


# --------------------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------------------
def _hub(path: str) -> str:
    return f"{settings.hub_public_url.rstrip('/')}{path}"


def _try_email(to: str | None, subject: str, body: str) -> bool:
    if not to:
        return False
    try:
        dispatch_email(to=to, subject=subject, body=body)
        return True
    except Exception:  # noqa: BLE001
        return False


async def _notify(db: AsyncSession, user_id: int | None, *, title: str, body: str, kind: str) -> None:
    if user_id:
        db.add(AppNotification(user_id=user_id, title=title[:200], body=body[:500], kind=kind, read=False))


async def _my_children(db: AsyncSession, user: User) -> list[StudentProfile]:
    email = (user.email or "").lower()
    return list(
        (
            await db.execute(
                select(StudentProfile)
                .where(or_(func.lower(StudentProfile.guardian_email) == email, StudentProfile.user_id == user.id))
                .order_by(StudentProfile.full_name)
            )
        )
        .scalars()
        .all()
    )


async def _staff_membership(db: AsyncSession, user: User, *, manage: bool) -> Membership:
    roles = MANAGE_ROLES if manage else STAFF_ROLES
    m = (
        await db.execute(
            select(Membership).where(Membership.user_id == user.id, Membership.role.in_(list(roles)))
        )
    ).scalars().first()
    if m is None:
        raise HTTPException(
            status_code=403,
            detail="School administrators only" if manage else "School staff only",
        )
    return m


async def _confirmed_count(db: AsyncSession, activity_id: int) -> int:
    return int(
        (
            await db.execute(
                select(func.count())
                .select_from(ActivityRegistration)
                .where(ActivityRegistration.activity_id == activity_id, ActivityRegistration.status == "Confirmed")
            )
        ).scalar_one()
        or 0
    )


def _activity_dict(a: SchoolActivity, *, confirmed: int = 0, pending: int = 0, waitlist: int = 0) -> dict[str, Any]:
    spots = None if a.capacity is None else max(0, int(a.capacity) - confirmed)
    expired = bool(a.deadline and a.deadline < date.today())
    return {
        "id": a.id,
        "organisation_id": a.organisation_id,
        "title": a.title,
        "title_ar": a.title_ar,
        "description": a.description,
        "description_ar": a.description_ar,
        "category": a.category,
        "schedule": a.schedule,
        "location": a.location,
        "starts_on": a.starts_on.isoformat() if a.starts_on else None,
        "ends_on": a.ends_on.isoformat() if a.ends_on else None,
        "deadline": a.deadline.isoformat() if a.deadline else None,
        "price": float(a.price) if a.price is not None else None,
        "capacity": a.capacity,
        "min_age": a.min_age,
        "max_age": a.max_age,
        "status": a.status,
        "spots_left": spots,
        "full": spots == 0 if spots is not None else False,
        "registration_open": a.status == "open" and not expired,
        "counts": {"confirmed": confirmed, "pending": pending, "waitlist": waitlist},
    }


async def _counts(db: AsyncSession, activity_id: int) -> dict[str, int]:
    rows = (
        await db.execute(
            select(ActivityRegistration.status, func.count())
            .where(ActivityRegistration.activity_id == activity_id)
            .group_by(ActivityRegistration.status)
        )
    ).all()
    return {str(s): int(n) for s, n in rows}


def _age(dob: date | None) -> int | None:
    if dob is None:
        return None
    today = date.today()
    return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))


# --------------------------------------------------------------------------------------
# Routes
# --------------------------------------------------------------------------------------
def register(router: APIRouter) -> None:
    # ---------------- Parent: my schools ----------------
    @router.get("/parent/schools")
    async def parent_schools(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        kids = await _my_children(db, user)
        by_org: dict[int, list[StudentProfile]] = {}
        for k in kids:
            by_org.setdefault(k.organisation_id, []).append(k)
        if not by_org:
            return []
        orgs = (
            await db.execute(select(Organisation).where(Organisation.id.in_(list(by_org))).order_by(Organisation.name))
        ).scalars().all()
        out: list[dict] = []
        for o in orgs:
            if not await management_open(db, o):
                continue
            n_act = int(
                (
                    await db.execute(
                        select(func.count())
                        .select_from(SchoolActivity)
                        .where(SchoolActivity.organisation_id == o.id, SchoolActivity.status == "open")
                    )
                ).scalar_one()
                or 0
            )
            out.append(
                {
                    "id": o.id,
                    "name": o.name,
                    "name_ar": o.name_ar,
                    "slug": o.slug,
                    "city": o.city,
                    "address": o.address,
                    "phone": o.phone,
                    "email": o.email,
                    "website": o.website,
                    "logo_url": o.logo_url,
                    "description": o.description,
                    "description_ar": o.description_ar,
                    "children": [
                        {"id": k.id, "name": k.full_name, "year_label": k.year_label, "status": k.status}
                        for k in by_org[o.id]
                    ],
                    "activities_open": n_act,
                }
            )
        return out

    # ---------------- Parent: activities ----------------
    @router.get("/parent/activities")
    async def parent_activities(
        org_id: int | None = None,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        kids = await _my_children(db, user)
        org_ids = {k.organisation_id for k in kids}
        if org_id is not None:
            org_ids &= {org_id}
        if not org_ids:
            return {"activities": [], "children": [], "schools": []}
        orgs = {
            o.id: o
            for o in (await db.execute(select(Organisation).where(Organisation.id.in_(list(org_ids))))).scalars().all()
        }
        acts = (
            await db.execute(
                select(SchoolActivity)
                .where(SchoolActivity.organisation_id.in_(list(org_ids)), SchoolActivity.status.in_(["open", "closed"]))
                .order_by(SchoolActivity.starts_on.is_(None), SchoolActivity.starts_on, SchoolActivity.title)
            )
        ).scalars().all()
        my_regs = (
            await db.execute(
                select(ActivityRegistration).where(
                    ActivityRegistration.parent_user_id == user.id,
                    ActivityRegistration.activity_id.in_([a.id for a in acts] or [0]),
                )
            )
        ).scalars().all()
        regs_by_act: dict[int, list[ActivityRegistration]] = {}
        for r in my_regs:
            regs_by_act.setdefault(r.activity_id, []).append(r)
        out: list[dict] = []
        for a in acts:
            c = await _counts(db, a.id)
            d = _activity_dict(a, confirmed=c.get("Confirmed", 0), pending=c.get("Pending", 0), waitlist=c.get("Waitlist", 0))
            o = orgs.get(a.organisation_id)
            d["school_name"] = o.name if o else None
            d["school_name_ar"] = o.name_ar if o else None
            d["counts"] = None  # internal numbers are not for parents
            d["my_registrations"] = [
                {
                    "id": r.id,
                    "student_profile_id": r.student_profile_id,
                    "student_name": r.student_name,
                    "status": r.status,
                    "response_note": r.response_note,
                }
                for r in regs_by_act.get(a.id, [])
                if r.status != "Cancelled"
            ]
            out.append(d)
        return {
            "activities": out,
            "children": [
                {"id": k.id, "name": k.full_name, "organisation_id": k.organisation_id, "age": _age(k.date_of_birth)}
                for k in kids
                if k.organisation_id in orgs
            ],
            "schools": [{"id": o.id, "name": o.name, "name_ar": o.name_ar} for o in orgs.values()],
        }

    @router.post("/parent/activities/{activity_id}/register", status_code=201)
    async def parent_register(
        activity_id: int,
        body: RegisterBody,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        a = await db.get(SchoolActivity, activity_id)
        if a is None:
            raise HTTPException(status_code=404, detail="Activity not found")
        kids = {k.id: k for k in await _my_children(db, user)}
        kid = kids.get(body.student_profile_id)
        if kid is None or kid.organisation_id != a.organisation_id:
            raise HTTPException(status_code=403, detail="Choose one of your children at this school")
        if a.status != "open" or (a.deadline and a.deadline < date.today()):
            raise HTTPException(status_code=400, detail="Registration is closed for this activity")
        age = _age(kid.date_of_birth)
        if age is not None and ((a.min_age is not None and age < a.min_age) or (a.max_age is not None and age > a.max_age)):
            raise HTTPException(status_code=400, detail="This child is outside the age range for the activity")
        existing = (
            await db.execute(
                select(ActivityRegistration).where(
                    ActivityRegistration.activity_id == a.id,
                    ActivityRegistration.student_profile_id == kid.id,
                    ActivityRegistration.status != "Cancelled",
                )
            )
        ).scalars().first()
        if existing is not None:
            raise HTTPException(status_code=409, detail="Already registered for this activity")
        confirmed = await _confirmed_count(db, a.id)
        status = "Waitlist" if (a.capacity is not None and confirmed >= int(a.capacity)) else "Pending"
        reg = ActivityRegistration(
            activity_id=a.id,
            parent_user_id=user.id,
            student_profile_id=kid.id,
            student_name=kid.full_name,
            note=(body.note or "").strip() or None,
            status=status,
        )
        db.add(reg)
        await db.flush()
        org = await db.get(Organisation, a.organisation_id)
        admins = (
            await db.execute(
                select(Membership).where(
                    Membership.organisation_id == a.organisation_id, Membership.role.in_(list(MANAGE_ROLES))
                )
            )
        ).scalars().all()
        title = f"New activity registration: {a.title}"
        text = f"{kid.full_name} ({user.full_name or user.email}) registered for “{a.title}” — {status}."
        for m in admins:
            await _notify(db, m.user_id, title=title, body=text, kind="activity_registration")
        if org is not None:
            _try_email(
                org.email,
                title,
                f"Hello,\n\n{text}\n\nReview it in your dashboard: {_hub('/dashboard/activities')}\n\n— Madrasti\n",
            )
        await db.commit()
        return {"ok": True, "id": reg.id, "status": status}

    @router.post("/parent/registrations/{registration_id}/cancel")
    async def parent_cancel(
        registration_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        r = await db.get(ActivityRegistration, registration_id)
        if r is None or r.parent_user_id != user.id:
            raise HTTPException(status_code=404, detail="Registration not found")
        r.status = "Cancelled"
        a = await db.get(SchoolActivity, r.activity_id)
        if a is not None:
            admins = (
                await db.execute(
                    select(Membership).where(
                        Membership.organisation_id == a.organisation_id, Membership.role.in_(list(MANAGE_ROLES))
                    )
                )
            ).scalars().all()
            for m in admins:
                await _notify(
                    db,
                    m.user_id,
                    title=f"Registration cancelled: {a.title}",
                    body=f"{r.student_name} was withdrawn by the parent.",
                    kind="activity_registration",
                )
        await db.commit()
        return {"ok": True}

    # ---------------- School: manage activities ----------------
    @router.get("/school/activities")
    async def school_activities(
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        m = await _staff_membership(db, user, manage=False)
        acts = (
            await db.execute(
                select(SchoolActivity)
                .where(SchoolActivity.organisation_id == m.organisation_id)
                .order_by(SchoolActivity.created_at.desc())
            )
        ).scalars().all()
        out = []
        for a in acts:
            c = await _counts(db, a.id)
            out.append(
                _activity_dict(a, confirmed=c.get("Confirmed", 0), pending=c.get("Pending", 0), waitlist=c.get("Waitlist", 0))
            )
        return out

    def _clean(data: dict[str, Any]) -> dict[str, Any]:
        if "category" in data and data["category"] not in CATEGORIES:
            raise HTTPException(status_code=400, detail="Unknown category")
        if "status" in data and data["status"] not in ("open", "closed"):
            raise HTTPException(status_code=400, detail="Status must be open or closed")
        for k in ("title", "title_ar", "description", "description_ar", "schedule", "location"):
            if k in data and isinstance(data[k], str):
                data[k] = data[k].strip() or None
        return data

    @router.post("/school/activities", status_code=201)
    async def school_activity_create(
        body: ActivityIn,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        m = await _staff_membership(db, user, manage=True)
        org = await db.get(Organisation, m.organisation_id)
        if org is not None:
            await require_management(db, org)
        data = _clean(body.model_dump())
        a = SchoolActivity(organisation_id=m.organisation_id, created_by_user_id=user.id, **data)
        db.add(a)
        await db.commit()
        await db.refresh(a)
        return _activity_dict(a)

    async def _own_activity(db: AsyncSession, user: User, activity_id: int, *, manage: bool) -> SchoolActivity:
        m = await _staff_membership(db, user, manage=manage)
        a = await db.get(SchoolActivity, activity_id)
        if a is None or a.organisation_id != m.organisation_id:
            raise HTTPException(status_code=404, detail="Activity not found")
        return a

    @router.patch("/school/activities/{activity_id}")
    async def school_activity_patch(
        activity_id: int,
        body: ActivityPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        a = await _own_activity(db, user, activity_id, manage=True)
        data = _clean(body.model_dump(exclude_unset=True))
        for k, v in data.items():
            setattr(a, k, v)
        await db.commit()
        await db.refresh(a)
        c = await _counts(db, a.id)
        return _activity_dict(a, confirmed=c.get("Confirmed", 0), pending=c.get("Pending", 0), waitlist=c.get("Waitlist", 0))

    @router.delete("/school/activities/{activity_id}")
    async def school_activity_delete(
        activity_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        a = await _own_activity(db, user, activity_id, manage=True)
        regs = (
            await db.execute(select(ActivityRegistration).where(ActivityRegistration.activity_id == a.id))
        ).scalars().all()
        if any(r.status in ("Pending", "Confirmed", "Waitlist") for r in regs):
            a.status = "closed"
            await db.commit()
            return {"ok": True, "deleted": False, "status": "closed"}
        for r in regs:
            await db.delete(r)
        await db.delete(a)
        await db.commit()
        return {"ok": True, "deleted": True}

    @router.get("/school/activities/{activity_id}/registrations")
    async def school_registrations(
        activity_id: int,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> list[dict]:
        a = await _own_activity(db, user, activity_id, manage=False)
        regs = (
            await db.execute(
                select(ActivityRegistration)
                .where(ActivityRegistration.activity_id == a.id)
                .order_by(ActivityRegistration.created_at)
            )
        ).scalars().all()
        out = []
        for r in regs:
            sp = await db.get(StudentProfile, r.student_profile_id) if r.student_profile_id else None
            parent = await db.get(User, r.parent_user_id)
            out.append(
                {
                    "id": r.id,
                    "student_name": r.student_name,
                    "year_label": sp.year_label if sp else None,
                    "guardian_name": (sp.guardian_name if sp else None) or (parent.full_name if parent else None),
                    "guardian_email": (sp.guardian_email if sp else None) or (parent.email if parent else None),
                    "guardian_phone": sp.guardian_phone if sp else None,
                    "status": r.status,
                    "note": r.note,
                    "response_note": r.response_note,
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
            )
        return out

    @router.patch("/school/registrations/{registration_id}")
    async def school_registration_patch(
        registration_id: int,
        body: RegistrationPatch,
        db: AsyncSession = Depends(get_db),
        user: User = Depends(get_current_user),
    ) -> dict:
        if body.status not in STATUSES:
            raise HTTPException(status_code=400, detail="Unknown status")
        r = await db.get(ActivityRegistration, registration_id)
        if r is None:
            raise HTTPException(status_code=404, detail="Registration not found")
        a = await _own_activity(db, user, r.activity_id, manage=True)
        if body.status == "Confirmed" and r.status != "Confirmed" and a.capacity is not None:
            if await _confirmed_count(db, a.id) >= int(a.capacity):
                raise HTTPException(status_code=400, detail="The activity is full — raise the capacity or use the waiting list")
        changed = r.status != body.status
        r.status = body.status
        r.response_note = (body.note or "").strip() or None
        if changed:
            label = {
                "Confirmed": "confirmed",
                "Declined": "declined",
                "Waitlist": "moved to the waiting list",
                "Pending": "set back to pending",
                "Cancelled": "cancelled",
            }[body.status]
            title = f"{a.title}: registration {label}"
            text = f"{r.student_name}’s registration for “{a.title}” was {label}." + (
                f" Note from the school: {r.response_note}" if r.response_note else ""
            )
            await _notify(db, r.parent_user_id, title=title, body=text, kind="activity_registration")
            parent = await db.get(User, r.parent_user_id)
            if parent is not None:
                _try_email(
                    parent.email,
                    title,
                    f"Hello,\n\n{text}\n\nSee all activities: {_hub('/dashboard/activities')}\n\n— Madrasti\n",
                )
        await db.commit()
        return {"ok": True, "status": r.status}


register_module(
    ModuleSpec(
        code="family_tools",
        name="Family tools",
        description="My schools detail and school clubs & activities with child registration",
        default_enabled=True,
        register=register,
    )
)
