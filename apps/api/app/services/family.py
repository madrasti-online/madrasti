"""Parent-owned children, username logins, and school/tutor links."""

from __future__ import annotations

import re
import secrets

from fastapi import HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models import (
    FamilyChild,
    GlobalRole,
    Membership,
    MembershipRole,
    StudentProfile,
    TutorProfile,
    User,
)

CHILD_EMAIL_DOMAIN = "pupils.madrasti.online"
_USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")


def is_child_login_email(email: str | None) -> bool:
    return (email or "").strip().lower().endswith("@" + CHILD_EMAIL_DOMAIN)


def is_child_login(user: User) -> bool:
    return bool(getattr(user, "username", None)) and is_child_login_email(user.email)


def normalise_username(raw: str) -> str:
    username = (raw or "").strip().lower()
    if not _USERNAME_RE.match(username):
        raise HTTPException(
            status_code=400,
            detail="Username must be 3–32 characters: letters, numbers, dot, dash or underscore",
        )
    return username


def parent_owns_student_clause(user: User):
    """Parent sees a school child by stable user id, with email match for older rows."""
    email = (user.email or "").strip().lower()
    clauses = [StudentProfile.parent_user_id == user.id, StudentProfile.user_id == user.id]
    if email and not is_child_login_email(email):
        clauses.append(func.lower(StudentProfile.guardian_email) == email)
    return or_(*clauses)


async def parent_owns_student(db: AsyncSession, user: User, student: StudentProfile) -> bool:
    if student.user_id == user.id or student.parent_user_id == user.id:
        return True
    email = (user.email or "").strip().lower()
    guardian = (student.guardian_email or "").strip().lower()
    return bool(email and guardian and email == guardian and not is_child_login_email(email))


async def load_parent_students(db: AsyncSession, user: User) -> list[StudentProfile]:
    rows = (
        await db.execute(select(StudentProfile).where(parent_owns_student_clause(user)))
    ).scalars().all()
    email = (user.email or "").strip().lower()
    changed = False
    for student in rows:
        if student.parent_user_id is None and (student.guardian_email or "").strip().lower() == email:
            student.parent_user_id = user.id
            changed = True
        before = student.family_child_id
        await ensure_family_child_for_student(db, user, student)
        if student.family_child_id != before:
            changed = True
    if changed:
        await db.flush()
    return list(rows)


async def ensure_family_child_for_student(
    db: AsyncSession, parent: User, student: StudentProfile
) -> FamilyChild:
    if student.family_child_id:
        child = await db.get(FamilyChild, student.family_child_id)
        if child is not None and child.parent_user_id == parent.id:
            if student.user_id and child.user_id is None:
                child.user_id = student.user_id
            return child
    if student.user_id:
        existing = (
            await db.execute(
                select(FamilyChild).where(
                    FamilyChild.parent_user_id == parent.id,
                    FamilyChild.user_id == student.user_id,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            student.family_child_id = existing.id
            student.parent_user_id = parent.id
            return existing
    child = FamilyChild(
        parent_user_id=parent.id,
        full_name=student.full_name,
        user_id=student.user_id,
    )
    db.add(child)
    await db.flush()
    student.family_child_id = child.id
    student.parent_user_id = parent.id
    if not student.guardian_email:
        student.guardian_email = parent.email.lower()
    return child


async def attach_parent_by_guardian_email(db: AsyncSession, student: StudentProfile) -> None:
    email = (student.guardian_email or "").strip().lower()
    if not email or is_child_login_email(email):
        return
    parent = (await db.execute(select(User).where(func.lower(User.email) == email))).scalar_one_or_none()
    if parent is None or is_child_login(parent):
        return
    student.parent_user_id = parent.id
    await ensure_family_child_for_student(db, parent, student)


async def link_parent_students(db: AsyncSession, parent: User, organisation_id: int | None = None) -> int:
    email = (parent.email or "").strip().lower()
    if not email:
        return 0
    stmt = select(StudentProfile).where(func.lower(StudentProfile.guardian_email) == email)
    if organisation_id is not None:
        stmt = stmt.where(StudentProfile.organisation_id == organisation_id)
    rows = (await db.execute(stmt)).scalars().all()
    for student in rows:
        student.parent_user_id = parent.id
        await ensure_family_child_for_student(db, parent, student)
    return len(rows)


async def family_child_for_parent(db: AsyncSession, parent: User, child_id: int) -> FamilyChild:
    child = await db.get(FamilyChild, child_id)
    if child is None or child.parent_user_id != parent.id:
        raise HTTPException(status_code=404, detail="Child not found")
    return child


async def school_student_for_child(db: AsyncSession, child: FamilyChild) -> StudentProfile | None:
    if child.user_id:
        by_user = (
            await db.execute(
                select(StudentProfile).where(StudentProfile.user_id == child.user_id).limit(1)
            )
        ).scalar_one_or_none()
        if by_user is not None:
            return by_user
    return (
        await db.execute(
            select(StudentProfile).where(StudentProfile.family_child_id == child.id).limit(1)
        )
    ).scalar_one_or_none()


async def create_child_login(
    db: AsyncSession,
    *,
    parent: User,
    child: FamilyChild,
    username: str,
    password: str,
    organisation_id: int | None = None,
) -> User:
    if child.user_id:
        raise HTTPException(status_code=400, detail="This child already has a login")
    pwd = (password or "").strip()
    if len(pwd) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    uname = normalise_username(username)
    taken = (
        await db.execute(select(User.id).where(func.lower(User.username) == uname))
    ).scalar_one_or_none()
    if taken is not None:
        raise HTTPException(status_code=400, detail="That username is already used")
    email = f"child.{secrets.token_hex(8)}@{CHILD_EMAIL_DOMAIN}"
    user = User(
        email=email,
        username=uname,
        password_hash=hash_password(pwd),
        full_name=child.full_name,
        preferred_language=parent.preferred_language or "en",
        global_role=GlobalRole.user,
    )
    db.add(user)
    await db.flush()
    child.user_id = user.id
    org_ids = {organisation_id} if organisation_id is not None else set()
    students = (
        await db.execute(select(StudentProfile).where(StudentProfile.family_child_id == child.id))
    ).scalars().all()
    for student in students:
        if student.user_id and student.user_id != user.id:
            raise HTTPException(status_code=400, detail="This child already has a login")
        student.user_id = user.id
        org_ids.add(student.organisation_id)
    for org_id in org_ids:
        already = (
            await db.execute(
                select(Membership.id).where(
                    Membership.user_id == user.id,
                    Membership.organisation_id == org_id,
                    Membership.role == MembershipRole.student,
                )
            )
        ).scalar_one_or_none()
        if already is None:
            db.add(
                Membership(
                    user_id=user.id,
                    organisation_id=org_id,
                    role=MembershipRole.student,
                )
            )
    return user


async def parent_owns_child_user(db: AsyncSession, parent: User, child_user_id: int) -> FamilyChild | None:
    child = (
        await db.execute(
            select(FamilyChild).where(
                FamilyChild.parent_user_id == parent.id,
                FamilyChild.user_id == child_user_id,
            )
        )
    ).scalar_one_or_none()
    if child is not None:
        return child
    student = (
        await db.execute(
            select(StudentProfile).where(
                StudentProfile.user_id == child_user_id,
                parent_owns_student_clause(parent),
            )
        )
    ).scalar_one_or_none()
    if student is None:
        return None
    return await ensure_family_child_for_student(db, parent, student)


async def assert_not_staff_or_tutor(db: AsyncSession, user: User) -> None:
    roles = {m.role for m in (user.memberships or [])}
    staff = {
        MembershipRole.school_admin,
        MembershipRole.school_manager,
        MembershipRole.teacher,
        MembershipRole.assistant,
        MembershipRole.accountant,
    }
    if roles & staff:
        raise HTTPException(status_code=400, detail="A school staff account cannot be a child login")
    tutor = (
        await db.execute(select(TutorProfile.id).where(TutorProfile.user_id == user.id))
    ).scalar_one_or_none()
    if tutor is not None:
        raise HTTPException(status_code=400, detail="A private tutor account cannot be a child login")
