"""Ensure demo logins + rich mobile data (homework, progress, messages, notifications).

Safe to re-run. Password for all: Password123!
"""

from __future__ import annotations

import asyncio
import sys
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy import delete, select

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models import (
    ClassGroup,
    DirectMessage,
    Enrollment,
    FeeInvoice,
    GlobalRole,
    Membership,
    MembershipRole,
    Organisation,
    StudentProfile,
    TutorProfile,
    User,
)
from app.models.learning import AppNotification, HomeworkAssignment, HomeworkSubmission, ProgressEntry
import app.modules  # noqa: F401

PASSWORD = "Password123!"


async def _user(db, email: str, full_name: str, global_role: GlobalRole | None = None) -> User:
    email = email.lower()
    u = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if u is None:
        u = User(
            email=email,
            full_name=full_name,
            password_hash=hash_password(PASSWORD),
            is_active=True,
            global_role=global_role or GlobalRole.user,
        )
        db.add(u)
        await db.flush()
    else:
        u.full_name = full_name
        u.password_hash = hash_password(PASSWORD)
        u.is_active = True
        if global_role is not None:
            u.global_role = global_role
    return u


async def _membership(db, user_id: int, org_id: int, role: MembershipRole) -> None:
    existing = (
        await db.execute(
            select(Membership).where(
                Membership.user_id == user_id,
                Membership.organisation_id == org_id,
                Membership.role == role,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(Membership(user_id=user_id, organisation_id=org_id, role=role))


async def seed() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as db:
        orgs = (await db.execute(select(Organisation).order_by(Organisation.id))).scalars().all()
        if not orgs:
            raise SystemExit("No organisations — run scripts/seed.py first")
        org = orgs[0]
        if not org.join_code:
            org.join_code = "DEMO01"
        org.parent_link_password_hash = hash_password("LinkKids1!")
        classes = (
            await db.execute(
                select(ClassGroup).where(ClassGroup.organisation_id == org.id).order_by(ClassGroup.id)
            )
        ).scalars().all()
        if not classes:
            cg = ClassGroup(
                organisation_id=org.id,
                name="1A",
                year_label="Year 1",
                teacher_name="Ustadh Karim",
                room="R1",
                capacity=28,
                status="Active",
            )
            db.add(cg)
            await db.flush()
            classes = [cg]
        cg = classes[0]

        admin = await _user(db, "admin@madrasti.online", "Platform Admin", GlobalRole.platform_admin)
        school = await _user(db, "school@madrasti.online", "School Admin")
        teacher = await _user(db, "teacher@madrasti.online", "Ustadh Karim")
        # alias commonly used in docs
        await _user(db, "tutor@madrasti.online", "Ustadh Karim")
        parent = await _user(db, "parent@madrasti.online", "Amina Rahman")
        student = await _user(db, "student@madrasti.online", "Layla Rahman")

        await _membership(db, school.id, org.id, MembershipRole.school_admin)
        await _membership(db, teacher.id, org.id, MembershipRole.teacher)
        await _membership(db, parent.id, org.id, MembershipRole.parent)
        await _membership(db, student.id, org.id, MembershipRole.student)

        # Tutor marketplace profile for teacher@
        if (await db.execute(select(TutorProfile).where(TutorProfile.user_id == teacher.id))).scalar_one_or_none() is None:
            db.add(
                TutorProfile(
                    user_id=teacher.id,
                    display_name="Ustadh Karim",
                    slug="teacher-demo-karim",
                    subjects="Arabic,Quran,Islamic Studies",
                    city=org.city or "London",
                    country_code="GB",
                    is_listed=True,
                    is_verified=True,
                    is_featured=True,
                    can_publish_paid=True,
                    rate_from_gbp=Decimal("25.00"),
                )
            )

        # Parent children (guardian_email must match parent login)
        kids = (
            await db.execute(
                select(StudentProfile).where(StudentProfile.guardian_email == parent.email)
            )
        ).scalars().all()
        if not kids:
            # Re-point or create two students for parent@
            existing_students = (
                await db.execute(
                    select(StudentProfile)
                    .where(StudentProfile.organisation_id == org.id)
                    .order_by(StudentProfile.id)
                    .limit(2)
                )
            ).scalars().all()
            if existing_students:
                for s in existing_students:
                    s.guardian_name = parent.full_name
                    s.guardian_email = parent.email
                    s.guardian_phone = "+44 7700 900001"
                kids = list(existing_students)
            else:
                for name, year in (("Layla Rahman", "Year 3"), ("Yusuf Rahman", "Year 1")):
                    s = StudentProfile(
                        organisation_id=org.id,
                        full_name=name,
                        year_label=year,
                        guardian_name=parent.full_name,
                        guardian_email=parent.email,
                        guardian_phone="+44 7700 900001",
                        status="Active",
                    )
                    db.add(s)
                await db.flush()
                kids = (
                    await db.execute(
                        select(StudentProfile).where(StudentProfile.guardian_email == parent.email)
                    )
                ).scalars().all()

        # Link student@ to first child profile
        primary = kids[0]
        primary.user_id = student.id
        primary.full_name = "Layla Rahman"
        primary.status = "Active"

        for s in kids:
            en = (
                await db.execute(
                    select(Enrollment).where(
                        Enrollment.class_group_id == cg.id,
                        Enrollment.student_id == s.id,
                    )
                )
            ).scalar_one_or_none()
            if en is None:
                db.add(Enrollment(class_group_id=cg.id, student_id=s.id, status="Active"))

        cg.teacher_name = "Ustadh Karim"

        # Fresh mobile learning demo for this org
        await db.execute(
            delete(HomeworkSubmission).where(
                HomeworkSubmission.assignment_id.in_(
                    select(HomeworkAssignment.id).where(HomeworkAssignment.organisation_id == org.id)
                )
            )
        )
        await db.execute(delete(HomeworkAssignment).where(HomeworkAssignment.organisation_id == org.id))
        await db.execute(delete(ProgressEntry).where(ProgressEntry.organisation_id == org.id))
        await db.flush()

        today = date.today()
        hw_specs = [
            ("Memorise Surah Al-Fatiha", "Recite with tajweed. Record audio if possible.", today + timedelta(days=3)),
            ("Arabic handwriting worksheet", "Complete pages 4–6 and upload a photo.", today + timedelta(days=5)),
            ("Islamic Studies quiz prep", "Revise pillars of Islam for next class.", today + timedelta(days=7)),
            ("Qaida lesson 12 practice", "Read aloud with a parent for 10 minutes.", today + timedelta(days=2)),
        ]
        assignments: list[HomeworkAssignment] = []
        for title, instructions, due in hw_specs:
            a = HomeworkAssignment(
                organisation_id=org.id,
                class_group_id=cg.id,
                title=title,
                instructions=instructions,
                due_on=due,
                submission_type="file",
                status="Published",
                created_by_user_id=teacher.id,
            )
            db.add(a)
            assignments.append(a)
        await db.flush()

        # Student submitted first homework
        db.add(
            HomeworkSubmission(
                assignment_id=assignments[0].id,
                student_id=primary.id,
                comment="Practised with mum.",
                file_name="fatiha-practice.m4a",
                file_url="https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                status="submitted",
            )
        )
        db.add(
            HomeworkSubmission(
                assignment_id=assignments[1].id,
                student_id=primary.id,
                comment="Done.",
                file_name="handwriting.jpg",
                file_url="https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                grade="A",
                feedback="Beautiful writing — keep spacing even.",
                status="returned",
            )
        )

        progress_specs = [
            ("Quran progress", "Confident on short surahs; working on fluency.", "Good", 78),
            ("Arabic reading", "Improved letter recognition this half-term.", "Very good", 85),
            ("Attendance note", "Excellent attendance this month.", "Excellent", 96),
        ]
        for title, summary, label, pct in progress_specs:
            db.add(
                ProgressEntry(
                    organisation_id=org.id,
                    student_id=primary.id,
                    class_group_id=cg.id,
                    title=title,
                    summary=summary,
                    score_label=label,
                    percent=pct,
                    published=True,
                    created_by_user_id=teacher.id,
                )
            )
        if len(kids) > 1:
            db.add(
                ProgressEntry(
                    organisation_id=org.id,
                    student_id=kids[1].id,
                    class_group_id=cg.id,
                    title="Settling in well",
                    summary="Positive start in Year 1 Arabic circle.",
                    score_label="Good",
                    percent=80,
                    published=True,
                    created_by_user_id=teacher.id,
                )
            )

        # Fees for parent
        inv_exists = (
            await db.execute(
                select(FeeInvoice).where(FeeInvoice.payer_email == parent.email).limit(1)
            )
        ).scalar_one_or_none()
        if inv_exists is None:
            db.add(
                FeeInvoice(
                    organisation_id=org.id,
                    invoice_no=f"INV-DEMO-{org.id}-1001",
                    family_name="Rahman",
                    payer_email=parent.email,
                    student_name=primary.full_name,
                    description="Term tuition (demo)",
                    amount_gbp=Decimal("95.00"),
                    due_on=today + timedelta(days=14),
                    status="Due",
                )
            )
            db.add(
                FeeInvoice(
                    organisation_id=org.id,
                    invoice_no=f"INV-DEMO-{org.id}-1002",
                    family_name="Rahman",
                    payer_email=parent.email,
                    student_name=kids[1].full_name if len(kids) > 1 else primary.full_name,
                    description="Books & materials (demo)",
                    amount_gbp=Decimal("25.00"),
                    due_on=today - timedelta(days=7),
                    status="Paid",
                )
            )

        # Direct messages (recipient is email on this model)
        await db.execute(
            delete(DirectMessage).where(
                DirectMessage.sender_user_id.in_([parent.id, teacher.id, school.id, student.id])
            )
        )
        msgs = [
            (teacher.id, parent.email, "Parents evening", "Please confirm if Thursday 6pm works for Layla's meeting."),
            (parent.id, teacher.email, "Re: Parents evening", "Thursday works — thank you Ustadh."),
            (school.id, parent.email, "School trip consent", "Consent form for the museum trip is due Friday."),
            (teacher.id, student.email, "Homework reminder", "Don't forget Surah Al-Fatiha practice before Wednesday."),
            (student.id, teacher.email, "Submitted", "I uploaded my Fatiha practice recording."),
        ]
        for sender_id, recipient_email, subject, body in msgs:
            db.add(
                DirectMessage(
                    organisation_id=org.id,
                    sender_user_id=sender_id,
                    recipient_email=recipient_email,
                    subject=subject,
                    body=body,
                    related_child=primary.full_name,
                )
            )

        # Notifications (clear old for these users then reseed)
        demo_user_ids = [admin.id, school.id, teacher.id, parent.id, student.id]
        await db.execute(delete(AppNotification).where(AppNotification.user_id.in_(demo_user_ids)))
        notifs = [
            (parent.id, "New homework assigned", "Memorise Surah Al-Fatiha is due soon.", "homework"),
            (parent.id, "Fee reminder", "Term tuition invoice is due in 14 days.", "fees"),
            (parent.id, "Message from teacher", "Ustadh Karim sent you a message.", "message"),
            (teacher.id, "Submission received", "Layla Rahman submitted homework.", "homework"),
            (teacher.id, "Class roster ready", f"{cg.name} has students enrolled for attendance.", "class"),
            (student.id, "Homework due", "Arabic handwriting worksheet is due this week.", "homework"),
            (student.id, "Progress published", "Your Quran progress report is available.", "progress"),
            (school.id, "Demo school workspace", "You are logged in as school admin for demo data.", "general"),
            (admin.id, "Platform ready", "Madrasti demo environment is seeded for testing.", "general"),
        ]
        for uid, title, body, kind in notifs:
            db.add(AppNotification(user_id=uid, title=title, body=body, kind=kind, read=False))

        await db.commit()

        print("Mobile demo seed OK")
        print("Password for all: Password123!")
        print("  admin@madrasti.online     platform admin")
        print("  school@madrasti.online    school admin")
        print("  teacher@madrasti.online   teacher")
        print("  tutor@madrasti.online     tutor alias")
        print("  parent@madrasti.online    parent")
        print("  student@madrasti.online   student")
        print(f"  school={org.name} class={cg.name} kids={len(kids)}")
        print(f"  join_code={org.join_code}  link_password=LinkKids1!")


if __name__ == "__main__":
    asyncio.run(seed())
