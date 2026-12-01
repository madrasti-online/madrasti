"""Seed a clear @test.com demo for QA: 2 schools + 2 tutors + mixed parents.

Safe to re-run: only removes previous @test.com / test-* org rows.
Password for every account: Password123!
"""

from __future__ import annotations

import asyncio
import json
import sys
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy import delete, or_, select

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import AsyncSessionLocal, engine
from app.models import (
    Announcement,
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    DirectMessage,
    Enrollment,
    FeeInvoice,
    GlobalRole,
    Membership,
    MembershipRole,
    Organisation,
    OrgType,
    ParentInvite,
    ParentMeeting,
    SchoolStaffProfile,
    SchoolSubscription,
    StudentProfile,
    SubscriptionPackage,
    TeacherInvite,
    TutorBooking,
    TutorOffering,
    TutorProfile,
    User,
)

PASSWORD = "Password123!"
DEMO_PDF = "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"

# Stable public placeholders (faces / places)
FACE = "https://i.pravatar.cc/300?u={key}"
COVER = [
    "https://images.unsplash.com/photo-1580582932707-520aed937b7b?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1509062522246-3755977927d7?w=1400&h=500&fit=crop",
]
LOGO = [
    "https://images.unsplash.com/photo-1562774053-701939374585?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=240&h=240&fit=crop",
]
GALLERY = [
    "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=900&h=600&fit=crop",
    "https://images.unsplash.com/photo-1577896851231-70ef18881754?w=900&h=600&fit=crop",
]


def face(key: str) -> str:
    return FACE.format(key=key)


def docs(label: str) -> str:
    return json.dumps(
        [
            {
                "id": f"{label}-id",
                "label": "Photo ID",
                "filename": "id.pdf",
                "url": DEMO_PDF,
                "uploaded_at": "2026-01-01T10:00:00Z",
            },
            {
                "id": f"{label}-dbs",
                "label": "Enhanced DBS",
                "filename": "dbs.pdf",
                "url": DEMO_PDF,
                "uploaded_at": "2026-01-02T10:00:00Z",
            },
            {
                "id": f"{label}-cert",
                "label": "Teaching certificate",
                "filename": "cert.pdf",
                "url": DEMO_PDF,
                "uploaded_at": "2026-01-03T10:00:00Z",
            },
        ]
    )


async def _user(
    db,
    email: str,
    full_name: str,
    *,
    phone: str | None = None,
    country: str = "GB",
    role: GlobalRole = GlobalRole.user,
) -> User:
    email = email.lower()
    u = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if u is None:
        u = User(
            email=email,
            password_hash=hash_password(PASSWORD),
            full_name=full_name,
            preferred_language="en",
            global_role=role,
            phone=phone,
            country_code=country,
            is_active=True,
        )
        db.add(u)
        await db.flush()
    else:
        u.full_name = full_name
        u.password_hash = hash_password(PASSWORD)
        u.phone = phone or u.phone
        u.country_code = country
        u.is_active = True
        u.global_role = role
    return u


async def _wipe_test(db) -> None:
    """Remove only previous @test.com / test-* org demo rows."""
    test_users = (
        await db.execute(select(User).where(User.email.like("%@test.com")))
    ).scalars().all()
    user_ids = [u.id for u in test_users]
    test_orgs = (
        await db.execute(
            select(Organisation).where(
                or_(Organisation.slug.like("test-%"), Organisation.email.like("%@test.com"))
            )
        )
    ).scalars().all()
    org_ids = [o.id for o in test_orgs]

    if org_ids:
        class_ids = (
            await db.execute(select(ClassGroup.id).where(ClassGroup.organisation_id.in_(org_ids)))
        ).scalars().all()
        if class_ids:
            sess_ids = (
                await db.execute(
                    select(AttendanceSession.id).where(AttendanceSession.class_group_id.in_(class_ids))
                )
            ).scalars().all()
            if sess_ids:
                await db.execute(delete(AttendanceMark).where(AttendanceMark.session_id.in_(sess_ids)))
                await db.execute(delete(AttendanceSession).where(AttendanceSession.id.in_(sess_ids)))
            await db.execute(delete(Enrollment).where(Enrollment.class_group_id.in_(class_ids)))
            await db.execute(delete(ClassGroup).where(ClassGroup.id.in_(class_ids)))
        await db.execute(delete(FeeInvoice).where(FeeInvoice.organisation_id.in_(org_ids)))
        await db.execute(delete(Announcement).where(Announcement.organisation_id.in_(org_ids)))
        await db.execute(delete(DirectMessage).where(DirectMessage.organisation_id.in_(org_ids)))
        await db.execute(delete(SchoolSubscription).where(SchoolSubscription.organisation_id.in_(org_ids)))
        await db.execute(delete(SchoolStaffProfile).where(SchoolStaffProfile.organisation_id.in_(org_ids)))
        await db.execute(delete(StudentProfile).where(StudentProfile.organisation_id.in_(org_ids)))
        await db.execute(delete(TeacherInvite).where(TeacherInvite.organisation_id.in_(org_ids)))
        await db.execute(delete(ParentInvite).where(ParentInvite.organisation_id.in_(org_ids)))
        await db.execute(delete(Membership).where(Membership.organisation_id.in_(org_ids)))
        await db.execute(delete(Organisation).where(Organisation.id.in_(org_ids)))

    if user_ids:
        tps = (
            await db.execute(select(TutorProfile).where(TutorProfile.user_id.in_(user_ids)))
        ).scalars().all()
        tp_ids = [t.id for t in tps]
        if tp_ids:
            off_ids = (
                await db.execute(select(TutorOffering.id).where(TutorOffering.tutor_profile_id.in_(tp_ids)))
            ).scalars().all()
            if off_ids:
                await db.execute(delete(TutorBooking).where(TutorBooking.offering_id.in_(off_ids)))
                await db.execute(delete(TutorOffering).where(TutorOffering.id.in_(off_ids)))
            await db.execute(delete(TutorProfile).where(TutorProfile.id.in_(tp_ids)))
        await db.execute(delete(ParentMeeting).where(ParentMeeting.teacher_user_id.in_(user_ids)))
        await db.execute(
            delete(TutorBooking).where(
                or_(TutorBooking.parent_user_id.in_(user_ids), TutorBooking.parent_email.like("%@test.com"))
            )
        )
        await db.execute(delete(SchoolStaffProfile).where(SchoolStaffProfile.user_id.in_(user_ids)))
        await db.execute(delete(Membership).where(Membership.user_id.in_(user_ids)))
        await db.execute(delete(User).where(User.id.in_(user_ids)))

    await db.commit()


async def _staff_profile(
    db,
    *,
    org_id: int,
    user: User,
    first: str,
    last: str,
    phone: str,
    title: str,
    dob: date,
    linked_teacher_user_id: int | None = None,
    assistant_tasks: list[str] | None = None,
) -> SchoolStaffProfile:
    row = SchoolStaffProfile(
        organisation_id=org_id,
        user_id=user.id,
        first_name=first,
        last_name=last,
        phone=phone,
        address=f"{10 + user.id} Demo Street",
        country="GB",
        date_of_birth=dob,
        title=title,
        notes=f"Demo staff profile for {user.email}",
        photo_url=face(user.email),
        docs_json=docs(user.email.split("@")[0]),
        linked_teacher_user_id=linked_teacher_user_id,
        assistant_tasks_json=json.dumps(assistant_tasks) if assistant_tasks else None,
    )
    db.add(row)
    return row


async def _student(
    db,
    *,
    org_id: int,
    first: str,
    last: str,
    year: str,
    parent_name: str,
    parent_email: str,
    parent_phone: str,
    dob: date,
    key: str,
) -> StudentProfile:
    s = StudentProfile(
        organisation_id=org_id,
        full_name=f"{first} {last}",
        first_name=first,
        last_name=last,
        address=f"{20 + abs(hash(key)) % 80} Family Close",
        country="GB",
        year_label=year,
        guardian_name=parent_name,
        guardian_email=parent_email.lower(),
        guardian_phone=parent_phone,
        status="Active",
        notes=f"Demo student ({key})",
        photo_url=face(key),
        date_of_birth=dob,
    )
    db.add(s)
    await db.flush()
    return s


async def seed() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        from app.db.migrate_lite import ensure_invite_columns

        await ensure_invite_columns(conn)

    async with AsyncSessionLocal() as db:
        await _wipe_test(db)

        pkg = (
            await db.execute(select(SubscriptionPackage).order_by(SubscriptionPackage.sort_order).limit(1))
        ).scalar_one_or_none()

        # ---------- Schools ----------
        schools_def = [
            {
                "key": "s1",
                "name": "Noor Test Academy",
                "name_ar": "أكاديمية النور التجريبية",
                "slug": "test-noor",
                "city": "Birmingham",
                "address": "12 Alum Rock Road, Birmingham B8 1QB",
                "lat": "52.4902",
                "lng": "-1.8550",
                "phone": "+44 121 555 1001",
                "email": "office1@test.com",
                "join": "TESTN1",
                "cover": COVER[0],
                "logo": LOGO[0],
            },
            {
                "key": "s2",
                "name": "Huda Test School",
                "name_ar": "مدرسة الهدى التجريبية",
                "slug": "test-huda",
                "city": "London",
                "address": "88 Whitechapel Road, London E1 1BU",
                "lat": "51.5152",
                "lng": "-0.0621",
                "phone": "+44 20 7946 1002",
                "email": "office2@test.com",
                "join": "TESTH2",
                "cover": COVER[1],
                "logo": LOGO[1],
            },
        ]
        orgs: dict[str, Organisation] = {}
        for i, s in enumerate(schools_def):
            org = Organisation(
                name=s["name"],
                name_ar=s["name_ar"],
                slug=s["slug"],
                org_type=OrgType.school,
                city=s["city"],
                country_code="GB",
                address=s["address"],
                phone=s["phone"],
                email=s["email"],
                website=f"https://example.com/{s['slug']}",
                description=f"{s['name']} — full demo school for QA. Edit any field to see hub reflection.",
                description_ar=f"{s['name_ar']} — بيانات تجريبية.",
                logo_url=s["logo"],
                cover_image_url=s["cover"],
                gallery_json=json.dumps(GALLERY),
                latitude=Decimal(s["lat"]),
                longitude=Decimal(s["lng"]),
                place_id=f"ChIJ_test_{s['key']}",
                currency="gbp",
                is_listed=True,
                is_verified=True,
                is_claimed=True,
                is_featured=True,
                join_code=s["join"],
                details_json=json.dumps(
                    {
                        "contact_first_name": "Demo",
                        "contact_last_name": "Contact",
                        "contact_email": s["email"],
                        "contact_phone": s["phone"],
                    }
                ),
            )
            db.add(org)
            await db.flush()
            orgs[s["key"]] = org
            if pkg:
                db.add(
                    SchoolSubscription(
                        organisation_id=org.id,
                        package_id=pkg.id,
                        plan=pkg.name,
                        amount_gbp=pkg.price_gbp,
                        renews_on="2027-01-01",
                        status="Active",
                    )
                )
            db.add(
                Announcement(
                    organisation_id=org.id,
                    title=f"Welcome to {org.name}",
                    body="Demo announcement — parents and staff can see school updates.",
                    author_name="Demo seed",
                    status="Published",
                )
            )

        # ---------- Staff per school ----------
        staff_plan = {
            "s1": {
                "admin": ("admin1@test.com", "Khadija Malik", "Khadija", "Malik", "Head teacher"),
                "acct": ("acct1@test.com", "Omar Finance", "Omar", "Finance", "School accountant"),
                "t1": ("t1a@test.com", "Hamza Teacher", "Hamza", "Teacher", "Class teacher"),
                "t2": ("t1b@test.com", "Aisha Teacher", "Aisha", "Teacher", "Class teacher"),
                "a1": ("a1a@test.com", "Layla Assist", "Layla", "Assist", "Teaching assistant"),
                "a2": ("a1b@test.com", "Yusuf Assist", "Yusuf", "Assist", "Teaching assistant"),
            },
            "s2": {
                "admin": ("admin2@test.com", "Bilal Head", "Bilal", "Head", "Head teacher"),
                "acct": ("acct2@test.com", "Nadia Accounts", "Nadia", "Accounts", "School accountant"),
                "t1": ("t2a@test.com", "Ibrahim Teacher", "Ibrahim", "Teacher", "Class teacher"),
                "t2": ("t2b@test.com", "Fatima Teacher", "Fatima", "Teacher", "Class teacher"),
                "a1": ("a2a@test.com", "Sara Assist", "Sara", "Assist", "Teaching assistant"),
                "a2": ("a2b@test.com", "Adam Assist", "Adam", "Assist", "Teaching assistant"),
            },
        }
        roles = {
            "admin": MembershipRole.school_admin,
            "acct": MembershipRole.accountant,
            "t1": MembershipRole.teacher,
            "t2": MembershipRole.teacher,
            "a1": MembershipRole.assistant,
            "a2": MembershipRole.assistant,
        }
        staff_users: dict[str, dict[str, User]] = {"s1": {}, "s2": {}}
        for sk, plan in staff_plan.items():
            org = orgs[sk]
            for key, (email, full, first, last, title) in plan.items():
                phone = f"+44 7700 5{sk[-1]}{key[-1]}01"
                u = await _user(db, email, full, phone=phone)
                db.add(Membership(user_id=u.id, organisation_id=org.id, role=roles[key]))
                staff_users[sk][key] = u
            await db.flush()
            # profiles after flush so teacher ids exist for assistant link
            await _staff_profile(
                db,
                org_id=org.id,
                user=staff_users[sk]["admin"],
                first=plan["admin"][2],
                last=plan["admin"][3],
                phone=f"+44 7700 5{sk[-1]}101",
                title=plan["admin"][4],
                dob=date(1982, 3, 12),
            )
            await _staff_profile(
                db,
                org_id=org.id,
                user=staff_users[sk]["acct"],
                first=plan["acct"][2],
                last=plan["acct"][3],
                phone=f"+44 7700 5{sk[-1]}201",
                title=plan["acct"][4],
                dob=date(1988, 7, 4),
            )
            await _staff_profile(
                db,
                org_id=org.id,
                user=staff_users[sk]["t1"],
                first=plan["t1"][2],
                last=plan["t1"][3],
                phone=f"+44 7700 5{sk[-1]}301",
                title=plan["t1"][4],
                dob=date(1990, 1, 20),
            )
            await _staff_profile(
                db,
                org_id=org.id,
                user=staff_users[sk]["t2"],
                first=plan["t2"][2],
                last=plan["t2"][3],
                phone=f"+44 7700 5{sk[-1]}401",
                title=plan["t2"][4],
                dob=date(1991, 5, 15),
            )
            await _staff_profile(
                db,
                org_id=org.id,
                user=staff_users[sk]["a1"],
                first=plan["a1"][2],
                last=plan["a1"][3],
                phone=f"+44 7700 5{sk[-1]}501",
                title=plan["a1"][4],
                dob=date(1995, 9, 9),
                linked_teacher_user_id=staff_users[sk]["t1"].id,
                assistant_tasks=["attendance", "homework_check"],
            )
            await _staff_profile(
                db,
                org_id=org.id,
                user=staff_users[sk]["a2"],
                first=plan["a2"][2],
                last=plan["a2"][3],
                phone=f"+44 7700 5{sk[-1]}601",
                title=plan["a2"][4],
                dob=date(1996, 11, 2),
                linked_teacher_user_id=staff_users[sk]["t2"].id,
                assistant_tasks=["attendance", "homework_check"],
            )

        # ---------- Classes (2 per school) ----------
        classes: dict[str, ClassGroup] = {}
        class_defs = [
            ("s1", "c1", "Year 3A", "Year 3", "t1", "a1", "R101", "Core literacy, numeracy, and Islamic studies for Year 3."),
            ("s1", "c2", "Year 4B", "Year 4", "t2", "a2", "R102", "Building confidence in reading, writing, and Qur’an memorisation."),
            ("s2", "c3", "Year 5A", "Year 5", "t1", "a1", "L201", "Enquiry-led learning with Arabic language and science focus."),
            ("s2", "c4", "Year 6B", "Year 6", "t2", "a2", "L202", "Transition year preparing pupils for secondary pathways."),
        ]
        for sk, ck, name, year, tk, ak, room, desc in class_defs:
            t = staff_users[sk][tk]
            a = staff_users[sk][ak]
            cg = ClassGroup(
                organisation_id=orgs[sk].id,
                name=name,
                year_label=year,
                description=desc,
                teacher_name=t.full_name,
                teacher_user_id=t.id,
                assistant_name=a.full_name,
                assistant_user_id=a.id,
                room=room,
                capacity=25,
                status="Active",
            )
            db.add(cg)
            await db.flush()
            classes[ck] = cg

        # ---------- Parents + school students (mixed patterns) ----------
        # p1: 1 child in one class
        # p2: 2 children, one in each class (same school)
        # p3: 2 children, one in each school
        # p4: 4 children mixed across schools/classes
        # others: fill remaining seats

        parents_def = [
            ("p1@test.com", "Amina Solo", "+44 7700 900001"),
            ("p2@test.com", "Yusuf Twin", "+44 7700 900002"),
            ("p3@test.com", "Fatima Cross", "+44 7700 900003"),
            ("p4@test.com", "Omar Quartet", "+44 7700 900004"),
            ("p5@test.com", "Maryam One", "+44 7700 900005"),
            ("p6@test.com", "Ibrahim One", "+44 7700 900006"),
            ("p7@test.com", "Zainab One", "+44 7700 900007"),
            ("p8@test.com", "Hamza One", "+44 7700 900008"),
            ("p9@test.com", "Aisha One", "+44 7700 900009"),
            ("p10@test.com", "Bilal One", "+44 7700 900010"),
            ("p11@test.com", "Noor One", "+44 7700 900011"),
            ("p12@test.com", "Sara One", "+44 7700 900012"),
            ("p13@test.com", "Khalid One", "+44 7700 900013"),
            ("p14@test.com", "Huda One", "+44 7700 900014"),
            ("p15@test.com", "Rayyan One", "+44 7700 900015"),
        ]
        parents: dict[str, User] = {}
        for email, name, phone in parents_def:
            parents[email] = await _user(db, email, name, phone=phone)

        # memberships: parents join schools they have kids in
        parent_orgs = {
            "p1@test.com": ["s1"],
            "p2@test.com": ["s1"],
            "p3@test.com": ["s1", "s2"],
            "p4@test.com": ["s1", "s2"],
            "p5@test.com": ["s1"],
            "p6@test.com": ["s1"],
            "p7@test.com": ["s1"],
            "p8@test.com": ["s1"],
            "p9@test.com": ["s2"],
            "p10@test.com": ["s2"],
            "p11@test.com": ["s2"],
            "p12@test.com": ["s2"],
            "p13@test.com": ["s2"],
            "p14@test.com": ["s2"],
            "p15@test.com": ["s2"],
        }
        for email, sks in parent_orgs.items():
            for sk in sks:
                db.add(
                    Membership(
                        user_id=parents[email].id,
                        organisation_id=orgs[sk].id,
                        role=MembershipRole.parent,
                    )
                )

        # (class_key, first, last, parent_email, year, dob, key)
        kids = [
            # School1 Year 3A (5)
            ("c1", "Yusuf", "Solo", "p1@test.com", "Year 3", date(2017, 2, 14), "s1-yusuf"),
            ("c1", "Maryam", "Twin", "p2@test.com", "Year 3", date(2017, 6, 1), "s1-maryam"),
            ("c1", "Adam", "Cross", "p3@test.com", "Year 3", date(2017, 8, 22), "s1-adam"),
            ("c1", "Hana", "Quartet", "p4@test.com", "Year 3", date(2017, 4, 9), "s1-hana"),
            ("c1", "Zayd", "One", "p5@test.com", "Year 3", date(2017, 12, 3), "s1-zayd"),
            # School1 Year 4B (5)
            ("c2", "Layla", "Twin", "p2@test.com", "Year 4", date(2016, 3, 18), "s1-layla"),
            ("c2", "Idris", "Quartet", "p4@test.com", "Year 4", date(2016, 7, 7), "s1-idris"),
            ("c2", "Sara", "One", "p6@test.com", "Year 4", date(2016, 1, 25), "s1-sara"),
            ("c2", "Noah", "One", "p7@test.com", "Year 4", date(2016, 9, 30), "s1-noah"),
            ("c2", "Amina", "One", "p8@test.com", "Year 4", date(2016, 11, 11), "s1-amina"),
            # School2 Year 5A (5)
            ("c3", "Rayyan", "Cross", "p3@test.com", "Year 5", date(2015, 5, 5), "s2-rayyan"),
            ("c3", "Inaya", "Quartet", "p4@test.com", "Year 5", date(2015, 2, 2), "s2-inaya"),
            ("c3", "Musa", "One", "p9@test.com", "Year 5", date(2015, 8, 16), "s2-musa"),
            ("c3", "Rania", "One", "p10@test.com", "Year 5", date(2015, 10, 21), "s2-rania"),
            ("c3", "Harun", "One", "p11@test.com", "Year 5", date(2015, 12, 28), "s2-harun"),
            # School2 Year 6B (5)
            ("c4", "Sofia", "Quartet", "p4@test.com", "Year 6", date(2014, 4, 4), "s2-sofia"),
            ("c4", "Isa", "One", "p12@test.com", "Year 6", date(2014, 6, 6), "s2-isa"),
            ("c4", "Noor", "One", "p13@test.com", "Year 6", date(2014, 1, 19), "s2-noor"),
            ("c4", "Khalid", "One", "p14@test.com", "Year 6", date(2014, 9, 9), "s2-khalid"),
            ("c4", "Huda", "One", "p15@test.com", "Year 6", date(2014, 3, 13), "s2-huda"),
        ]

        students_by_key: dict[str, StudentProfile] = {}
        for ck, first, last, pemail, year, dob, key in kids:
            cg = classes[ck]
            parent = parents[pemail]
            # find org from class
            org_id = cg.organisation_id
            s = await _student(
                db,
                org_id=org_id,
                first=first,
                last=last,
                year=year,
                parent_name=parent.full_name,
                parent_email=pemail,
                parent_phone=parent.phone or "+44 7700 900000",
                dob=dob,
                key=key,
            )
            db.add(Enrollment(class_group_id=cg.id, student_id=s.id, status="Active"))
            students_by_key[key] = s

        await db.flush()

        # Attendance sample for each class
        today = date.today()
        for ck, cg in classes.items():
            enrolled = (
                await db.execute(
                    select(Enrollment).where(Enrollment.class_group_id == cg.id, Enrollment.status == "Active")
                )
            ).scalars().all()
            sess = AttendanceSession(
                class_group_id=cg.id,
                session_date=today - timedelta(days=1),
                status="Taken",
                taken_by="Demo seed",
            )
            db.add(sess)
            await db.flush()
            for i, e in enumerate(enrolled):
                status = "present" if i % 5 else ("late" if i % 7 == 0 else "present")
                if i == 3:
                    status = "absent"
                db.add(
                    AttendanceMark(
                        session_id=sess.id,
                        student_id=e.student_id,
                        status=status,
                        note="Demo mark" if status != "present" else None,
                    )
                )

        # Fees for a few families
        fee_rows = [
            ("c1", "s1-yusuf", "p1@test.com", "INV-TEST-1001", "Due"),
            ("c2", "s1-layla", "p2@test.com", "INV-TEST-1002", "Paid"),
            ("c3", "s2-rayyan", "p3@test.com", "INV-TEST-1003", "Due"),
            ("c4", "s2-sofia", "p4@test.com", "INV-TEST-1004", "Paid"),
        ]
        for ck, skey, pemail, inv, status in fee_rows:
            s = students_by_key[skey]
            db.add(
                FeeInvoice(
                    organisation_id=s.organisation_id,
                    invoice_no=inv,
                    family_name=s.last_name or "Family",
                    payer_email=pemail,
                    student_name=s.full_name,
                    student_id=s.id,
                    description="Term tuition (demo)",
                    amount_gbp=Decimal("85.00"),
                    currency="gbp",
                    due_on=today + timedelta(days=14),
                    status=status,
                    paid_at=None if status != "Paid" else None,
                )
            )

        # ---------- Tutors (2) each with 3 students ----------
        tutor1 = await _user(db, "tutor1@test.com", "Karim Private", phone="+44 7700 800001")
        tutor2 = await _user(db, "tutor2@test.com", "Sarah Private", phone="+44 7700 800002")
        tp1 = TutorProfile(
            user_id=tutor1.id,
            display_name="Ustadh Karim (Test)",
            display_name_ar="أستاذ كريم",
            first_name="Karim",
            last_name="Private",
            date_of_birth=date(1987, 4, 12),
            slug="test-tutor-karim",
            bio="Private Quran & Arabic tutor — demo profile. Edit to see reflection.",
            subjects="Quran,Arabic,Tajweed",
            city="London",
            country_code="GB",
            is_listed=True,
            is_verified=True,
            is_featured=True,
            can_publish_paid=True,
            rate_from_gbp=Decimal("35.00"),
            photo_url=face("tutor1@test.com"),
            cert_docs_json=docs("tutor1"),
            bank_details_json=json.dumps(
                {
                    "account_name": "Karim Private",
                    "bank_name": "Demo Bank",
                    "sort_code": "00-00-01",
                    "account_number": "12345678",
                }
            ),
            availability_slots_json=json.dumps(
                [{"dow": 0, "start": "16:00", "end": "17:00"}, {"dow": 2, "start": "17:00", "end": "18:00"}]
            ),
            timezone="Europe/London",
        )
        tp2 = TutorProfile(
            user_id=tutor2.id,
            display_name="Ustadha Sarah (Test)",
            display_name_ar="أستاذة سارة",
            first_name="Sarah",
            last_name="Private",
            date_of_birth=date(1990, 8, 8),
            slug="test-tutor-sarah",
            bio="Private Tajweed tutor — demo profile.",
            subjects="Tajweed,Quran",
            city="Birmingham",
            country_code="GB",
            is_listed=True,
            is_verified=True,
            is_featured=True,
            can_publish_paid=True,
            rate_from_gbp=Decimal("32.00"),
            photo_url=face("tutor2@test.com"),
            cert_docs_json=docs("tutor2"),
            bank_details_json=json.dumps(
                {
                    "account_name": "Sarah Private",
                    "bank_name": "Demo Bank",
                    "sort_code": "00-00-02",
                    "account_number": "87654321",
                }
            ),
            availability_slots_json=json.dumps(
                [{"dow": 1, "start": "15:00", "end": "16:00"}, {"dow": 3, "start": "18:00", "end": "19:00"}]
            ),
            timezone="Europe/London",
        )
        db.add(tp1)
        db.add(tp2)
        await db.flush()

        off1 = TutorOffering(
            tutor_profile_id=tp1.id,
            title="Quran 1-to-1 (Karim)",
            level="Beginner–Intermediate",
            mode="online",
            price_gbp=Decimal("35.00"),
            capacity=1,
            schedule="Mon/Wed evenings",
            start_time="16:00",
            end_time="17:00",
            days_of_week="Mon,Wed",
            notes="Demo offering — edit freely.",
            status="Live",
        )
        off2 = TutorOffering(
            tutor_profile_id=tp2.id,
            title="Tajweed small group (Sarah)",
            level="All levels",
            mode="hybrid",
            price_gbp=Decimal("28.00"),
            capacity=4,
            schedule="Tue/Thu",
            start_time="17:00",
            end_time="18:00",
            days_of_week="Tue,Thu",
            notes="Demo offering.",
            status="Live",
        )
        db.add(off1)
        db.add(off2)
        await db.flush()

        # Extra private-only parents for tutor students
        pt_users: dict[str, User] = {}
        for email, name, phone in [
            ("pt1@test.com", "Hassan Private", "+44 7700 811001"),
            ("pt2@test.com", "Leila Private", "+44 7700 811002"),
            ("pt3@test.com", "Tariq Private", "+44 7700 811003"),
            ("pt4@test.com", "Mona Private", "+44 7700 811004"),
            ("pt5@test.com", "Jamal Private", "+44 7700 811005"),
        ]:
            pt_users[email] = await _user(db, email, name, phone=phone)

        # Tutor1: Yusuf Solo (also school student) + 2 private
        yusuf = students_by_key["s1-yusuf"]
        for parent_email, parent_uid, student_name, slot, note, status in [
            (
                "p1@test.com",
                parents["p1@test.com"].id,
                yusuf.full_name,
                "Mon 16:00",
                "Also enrolled at Noor Test Academy Year 3A — parent should see school + tutor.",
                "Confirmed",
            ),
            ("pt1@test.com", pt_users["pt1@test.com"].id, "Ali Private", "Wed 16:00", "Private-only student", "Confirmed"),
            ("pt2@test.com", pt_users["pt2@test.com"].id, "Bilal Private", "Mon 17:00", "Private-only student", "Confirmed"),
        ]:
            db.add(
                TutorBooking(
                    offering_id=off1.id,
                    parent_user_id=parent_uid,
                    student_name=student_name,
                    parent_email=parent_email,
                    requested_slot=slot,
                    note=note,
                    status=status,
                )
            )

        # Tutor2: 3 private students
        for parent_email, student_name, slot, status in [
            ("pt3@test.com", "Omar Tajweed", "Tue 17:00", "Confirmed"),
            ("pt4@test.com", "Fatima Tajweed", "Thu 17:00", "Confirmed"),
            ("pt5@test.com", "Zainab Tajweed", "Tue 18:00", "Pending"),
        ]:
            db.add(
                TutorBooking(
                    offering_id=off2.id,
                    parent_user_id=pt_users[parent_email].id,
                    student_name=student_name,
                    parent_email=parent_email,
                    requested_slot=slot,
                    status=status,
                )
            )

        # p6 second child already only one in school — add sibling note via DirectMessage samples
        db.add(
            DirectMessage(
                organisation_id=orgs["s1"].id,
                sender_user_id=staff_users["s1"]["admin"].id,
                recipient_email="p1@test.com",
                subject="Welcome to Noor Test Academy",
                body="Demo message for Amina Solo about Yusuf.",
                related_child="Yusuf Solo",
            )
        )

        await db.commit()

        print("=" * 72)
        print("TEST DEMO SEEDED")
        print(f"Password for ALL accounts: {PASSWORD}")
        print("=" * 72)
        print("Schools: test-noor (Noor Test Academy), test-huda (Huda Test School)")
        print("Staff: admin1/2, acct1/2, t1a/t1b, t2a/t2b, a1a/a1b, a2a/a2b @test.com")
        print("Parents: p1..p15 @test.com + pt1..pt5 @test.com (tutor-only)")
        print("Tutors: tutor1@test.com, tutor2@test.com")
        print("Crossover: p1@test.com child Yusuf is in school class AND tutor1 booking")
        print("=" * 72)


if __name__ == "__main__":
    asyncio.run(seed())
