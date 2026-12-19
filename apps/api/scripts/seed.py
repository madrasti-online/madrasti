"""Seed module catalogue and rich demo data for local / soft-launch preview."""

from __future__ import annotations

import asyncio
import json
import sys
from datetime import date
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from sqlalchemy import delete, select

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal, engine
from app.db.base import Base
from app.models import (
    Announcement,
    AttendanceMark,
    AttendanceSession,
    ClaimRequest,
    ClassGroup,
    DirectMessage,
    Enrollment,
    Entitlement,
    FeeInvoice,
    GlobalRole,
    LiveClassJoin,
    LiveClassSession,
    MarketingCampaign,
    MarketplaceProduct,
    Membership,
    MembershipRole,
    ModuleDefinition,
    ModuleKind,
    OAuthIdentity,
    Organisation,
    OrgType,
    ParentInvite,
    RiskFlag,
    SafeguardingCase,
    SchoolInvite,
    SchoolSubscription,
    SubscriptionPackage,
    StudentProfile,
    TeachingCatalogOption,
    TutorApplication,
    TutorBooking,
    TutorOffering,
    TutorProfile,
    User,
)

TEACHING_CATALOG_DEFAULTS: list[tuple[str, list[str]]] = [
    ("language", ["English", "Arabic", "Turkish", "French", "Urdu", "German", "Others"]),
    ("age_group", ["4–6", "7–11", "12–16", "17+", "Adults"]),
    ("level", ["Beginner", "Intermediate", "Advanced", "GCSE", "A-Level"]),
    (
        "subject",
        [
            "Quran",
            "Tajweed",
            "Qaida",
            "Arabic",
            "Islamic Studies",
            "Maths",
            "English",
            "Science",
            "Turkish",
            "French",
            "Urdu",
            "Other",
        ],
    ),
    ("teaching_type", ["1-to-1", "Small group", "Large group", "Semester course"]),
]
from app.modules.registry import get_registered_modules
import app.modules  # noqa: F401

PASSWORD = "Password123!"

# Cover / logo / gallery stock (Unsplash) — different per school
COVERS = [
    "https://images.unsplash.com/photo-1580582932707-520aed937b7b?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1509062522246-3755977927d7?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1588072432836-e10032774350?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1577896851231-70ef18881754?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1427504494785-3a9ca7044f45?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1580584126903-c17d41830450?w=1400&h=500&fit=crop",
    "https://images.unsplash.com/photo-1607237138185-eedd9c632b0b?w=1400&h=500&fit=crop",
]
LOGOS = [
    "https://images.unsplash.com/photo-1562774053-701939374585?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1546410531-bb4caa6b424d?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1524178232363-1fb2b075b655?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1588075592446-265fd1e6e76f?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1571260899304-425eee4c8280?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1580582932707-520aed937b7b?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1497633762265-9d179a990aa6?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1509062522246-3755977927d7?w=240&h=240&fit=crop",
    "https://images.unsplash.com/photo-1523050854058-8df90110c9f1?w=240&h=240&fit=crop",
]
GALLERY_A = "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=900&h=600&fit=crop"
GALLERY_B = "https://images.unsplash.com/photo-1577896851231-70ef18881754?w=900&h=600&fit=crop"
TUTOR_PHOTOS = [
    "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&h=400&fit=crop",
    "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&h=400&fit=crop",
]

SCHOOLS = [
    ("Noor Academy Birmingham", "أكاديمية النور برمنغهام", "noor-academy-birmingham", "Birmingham", "Alum Rock Road, Birmingham B8 1QB", 52.4902, -1.8550, "ChIJZ-9Q8lZFcUgRQb0k0lXh2Q0"),
    ("Al-Huda Weekend School", "مدرسة الهدى", "al-huda-weekend-london", "London", "Whitechapel Road, London E1 1BU", 51.5152, -0.0621, "ChIJdd4hrwug2EcRmSrV3Vo6llI"),
    ("Madinah Institute Manchester", "معهد المدينة مانشستر", "madinah-institute-manchester", "Manchester", "Cheetham Hill Road, Manchester M8 8LQ", 53.5030, -2.2380, "ChIJ2_UmUkxNe0gRqmsaLFi8PME"),
    ("Iqra Primary Leeds", "إقرأ ليدز", "iqra-primary-leeds", "Leeds", "Chapeltown Road, Leeds LS7 3HY", 53.8142, -1.5335, "ChIJmb1k2koehkgRa_MkuGncKIM"),
    ("Tarbiyah Centre Bradford", "مركز التربية برادفورد", "tarbiyah-bradford", "Bradford", "Manningham Lane, Bradford BD8 7JF", 53.8072, -1.7650, "ChIJN1t_tDeuEmsRUsoyG83frY4"),
    ("Safa Academy Leicester", "أكاديمية الصفا", "safa-academy-leicester", "Leicester", "Belgrave Road, Leicester LE4 5PE", 52.6510, -1.1240, "ChIJc9U7FdaeDUgR4b0k0lXh2Q1"),
    ("An-Nour Sheffield", "النور شيفيلد", "an-nour-sheffield", "Sheffield", "Attercliffe Road, Sheffield S9 3RA", 53.3920, -1.4300, "ChIJdzUqNXzCeUgRQb0k0lXh2Q2"),
    ("Bayt Al-Ilm Glasgow", "بيت العلم غلاسكو", "bayt-al-ilm-glasgow", "Glasgow", "Pollokshaws Road, Glasgow G41 3SE", 55.8370, -4.2700, "ChIJ682iSlVmYkgRQb0k0lXh2Q3"),
    ("Nurul Islam Cardiff", "نور الإسلام كارديف", "nurul-islam-cardiff", "Cardiff", "City Road, Cardiff CF24 3BJ", 51.4890, -3.1670, "ChIJ9VPsNN7CbkgRQb0k0lXh2Q4"),
    ("Hikmah School Bristol", "مدرسة الحكمة بريستول", "hikmah-bristol", "Bristol", "Stapleton Road, Bristol BS5 0RA", 51.4660, -2.5650, "ChIJYdizgWaDcUgRQb0k0lXh2Q5"),
]

PARENT_NAMES = [
    ("Amina Rahman", "parent1@madrasti.online"),
    ("Yusuf Khan", "parent2@madrasti.online"),
    ("Fatima Ali", "parent3@madrasti.online"),
    ("Omar Hassan", "parent4@madrasti.online"),
    ("Maryam Siddiqui", "parent5@madrasti.online"),
    ("Ibrahim Malik", "parent6@madrasti.online"),
    ("Zainab Chowdhury", "parent7@madrasti.online"),
    ("Hamza Patel", "parent8@madrasti.online"),
    ("Aisha Begum", "parent9@madrasti.online"),
    ("Bilal Ahmed", "parent10@madrasti.online"),
]

STUDENT_FIRST = [
    "Yusuf", "Maryam", "Adam", "Hana", "Zayd", "Layla", "Idris", "Sara", "Noah", "Amina",
    "Rayyan", "Inaya", "Musa", "Rania", "Harun", "Sofia", "Isa", "Noor", "Khalid", "Huda",
]

PRIVATE_TUTORS = [
    ("Ustadh Karim", "private-karim", "Arabic,Quran", "London", 35),
    ("Ustadha Sarah", "private-sarah", "Tajweed,Quran", "Birmingham", 32),
    ("Ustadh Bilal", "private-bilal", "Islamic Studies", "Manchester", 28),
    ("Ustadha Noor", "private-noor", "Arabic Grammar", "Leeds", 30),
]

SCHOOL_TUTOR_NAMES = [
    "Ust. Hamza", "Sr. Aisha", "Ust. Yusuf", "Sr. Fatima", "Ust. Omar", "Sr. Maryam",
    "Ust. Ibrahim", "Sr. Zainab", "Ust. Khalid", "Sr. Hana", "Ust. Rayyan", "Sr. Layla",
    "Ust. Idris", "Sr. Sara", "Ust. Adam", "Sr. Inaya", "Ust. Musa", "Sr. Rania",
    "Ust. Harun", "Sr. Sofia",
]


async def _wipe_demo(db) -> None:
    """Remove previous schools / people demo rows so we can reseat cleanly."""
    for model in (
        AttendanceMark,
        AttendanceSession,
        Enrollment,
        LiveClassJoin,
        LiveClassSession,
        FeeInvoice,
        Announcement,
        DirectMessage,
        SafeguardingCase,
        MarketingCampaign,
        SchoolSubscription,
        RiskFlag,
        TutorBooking,
        TutorOffering,
        StudentProfile,
        ClassGroup,
        Membership,
        TutorApplication,
        ClaimRequest,
        Entitlement,
        SchoolInvite,
        ParentInvite,
        OAuthIdentity,
        TutorProfile,
    ):
        await db.execute(delete(model))

    # Keep platform admin; drop other users
    await db.execute(delete(User).where(User.email != "admin@madrasti.online"))
    await db.execute(delete(Organisation))
    await db.commit()


async def _ensure_user(db, email: str, full_name: str, role: GlobalRole = GlobalRole.user) -> User:
    user = (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()
    if user is None:
        user = User(
            email=email,
            password_hash=hash_password(PASSWORD),
            full_name=full_name,
            preferred_language="en",
            global_role=role,
            is_active=True,
        )
        db.add(user)
        await db.flush()
    else:
        user.full_name = full_name
        user.password_hash = hash_password(PASSWORD)
        user.is_active = True
        user.global_role = role
    return user


async def seed() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        from app.db.migrate_lite import ensure_invite_columns

        await ensure_invite_columns(conn)

    async with AsyncSessionLocal() as db:
        for spec in get_registered_modules():
            existing = await db.execute(select(ModuleDefinition).where(ModuleDefinition.code == spec.code))
            if existing.scalar_one_or_none() is None:
                db.add(
                    ModuleDefinition(
                        code=spec.code,
                        name=spec.name,
                        description=spec.description,
                        kind=ModuleKind.core if spec.default_enabled else ModuleKind.paid,
                        default_enabled=spec.default_enabled,
                    )
                )
        await db.commit()

        await _wipe_demo(db)

        admin = await _ensure_user(db, "admin@madrasti.online", "Platform Admin", GlobalRole.platform_admin)

        # Subscription packages (create / edit more in admin UI)
        await db.execute(delete(SubscriptionPackage))
        await db.flush()
        pkg_defs = [
            (
                "free_listing",
                "Free listing",
                "Public directory listing only — no school app seats.",
                "0",
                "monthly",
                0,
                ["public_listing"],
                10,
            ),
            (
                "starter_50",
                "School app — 50 students",
                "School dashboard for up to 50 students.",
                "39",
                "monthly",
                50,
                ["public_listing", "school_app", "parent_app", "messaging", "attendance", "join_qr", "announcements"],
                20,
            ),
            (
                "growth_200",
                "Growth — 200 students",
                "Includes online classes and marketing.",
                "79",
                "monthly",
                200,
                [
                    "public_listing",
                    "featured_listing",
                    "verified_badge",
                    "school_app",
                    "parent_app",
                    "messaging",
                    "fees",
                    "attendance",
                    "announcements",
                    "join_qr",
                    "marketing",
                    "custom_theme",
                    "quran",
                ],
                30,
            ),
            (
                "pro_unlimited",
                "Pro — unlimited",
                "Full platform for large schools.",
                "129",
                "monthly",
                None,
                [
                    "public_listing",
                    "featured_listing",
                    "verified_badge",
                    "school_app",
                    "parent_app",
                    "messaging",
                    "fees",
                    "attendance",
                    "online_classes",
                    "announcements",
                    "safeguarding",
                    "marketing",
                    "join_qr",
                    "custom_theme",
                    "quran",
                    "interactive_learning",
                    "hr_finance",
                ],
                40,
            ),
        ]
        packages: list[SubscriptionPackage] = []
        for code, name, desc, price, period, seats, opts, sort in pkg_defs:
            p = SubscriptionPackage(
                code=code,
                name=name,
                description=desc,
                price_gbp=Decimal(price),
                billing_period=period,
                max_students=seats,
                options_json=json.dumps(opts),
                is_active=True,
                sort_order=sort,
            )
            db.add(p)
            packages.append(p)
        await db.flush()

        orgs: list[Organisation] = []
        for i, (name, name_ar, slug, city, address, lat, lng, place_id) in enumerate(SCHOOLS):
            org = Organisation(
                name=name,
                name_ar=name_ar,
                slug=slug,
                org_type=OrgType.school,
                city=city,
                country_code="GB",
                address=address,
                phone=f"+44 121 555 {1000 + i:04d}",
                email=f"info@{slug.replace('-', '')[:18]}.example",
                website=f"https://example.com/{slug}",
                description=f"{name} offers weekend and evening Arabic, Quran and Islamic studies. Soft-launch demo listing — edit freely.",
                description_ar=f"{name_ar} — بيانات تجريبية للمعاينة.",
                logo_url=LOGOS[i],
                cover_image_url=COVERS[i],
                gallery_json=json.dumps([GALLERY_A, GALLERY_B, COVERS[(i + 3) % 10]]),
                latitude=Decimal(str(lat)),
                longitude=Decimal(str(lng)),
                place_id=place_id,
                is_listed=True,
                is_verified=i < 7,
                is_claimed=True,
                is_featured=i < 4,
                join_code=f"JOIN{i + 1:02d}",
            )
            db.add(org)
            orgs.append(org)
        await db.flush()

        # School admin on first school
        school_admin = await _ensure_user(db, "school@madrasti.online", "School Admin")
        db.add(Membership(user_id=school_admin.id, organisation_id=orgs[0].id, role=MembershipRole.school_admin))

        # 10 parents + 20 students (2 each), distributed across schools
        parents: list[User] = []
        for idx, (pname, email) in enumerate(PARENT_NAMES):
            p = await _ensure_user(db, email, pname)
            parents.append(p)
            org = orgs[idx % len(orgs)]
            db.add(Membership(user_id=p.id, organisation_id=org.id, role=MembershipRole.parent))
            for j in range(2):
                si = idx * 2 + j
                db.add(
                    StudentProfile(
                        organisation_id=org.id,
                        full_name=f"{STUDENT_FIRST[si]} {pname.split()[-1]}",
                        year_label=f"Year {(si % 6) + 1}",
                        guardian_name=pname,
                        guardian_email=email,
                        guardian_phone=f"+44 7700 900{si:03d}",
                        status="Active",
                    )
                )

        # Classes + subscription + fees on each school
        for i, org in enumerate(orgs):
            cg = ClassGroup(
                organisation_id=org.id,
                name=f"{(i % 5) + 1}A",
                year_label=f"Year {(i % 5) + 1}",
                teacher_name=SCHOOL_TUTOR_NAMES[i],
                room=f"R{i + 1}",
                capacity=28,
                status="Active",
            )
            db.add(cg)
            pkg = packages[i % len(packages)]
            db.add(
                SchoolSubscription(
                    organisation_id=org.id,
                    package_id=pkg.id,
                    plan=pkg.name,
                    amount_gbp=pkg.price_gbp,
                    renews_on="2026-12-01",
                    status="Active",
                )
            )
            if i < 3:
                db.add(
                    FeeInvoice(
                        organisation_id=org.id,
                        invoice_no=f"INV-{org.slug[:8].upper()}-{1001 + i}",
                        family_name=PARENT_NAMES[i][0].split()[-1],
                        payer_email=PARENT_NAMES[i][1],
                        student_name=f"{STUDENT_FIRST[i * 2]} {PARENT_NAMES[i][0].split()[-1]}",
                        description="Term tuition (demo)",
                        amount_gbp=Decimal("80.00"),
                        due_on=date(2026, 12, 1),
                        status="Due" if i % 2 == 0 else "Paid",
                    )
                )

        await db.flush()

        # Enroll first students into first class where possible
        students = (await db.execute(select(StudentProfile).order_by(StudentProfile.id).limit(20))).scalars().all()
        classes = (await db.execute(select(ClassGroup))).scalars().all()
        class_by_org = {c.organisation_id: c for c in classes}
        for s in students:
            cg = class_by_org.get(s.organisation_id)
            if cg:
                db.add(Enrollment(class_group_id=cg.id, student_id=s.id, status="Active"))

        # 4 private tutors
        for i, (name, slug, subjects, city, rate) in enumerate(PRIVATE_TUTORS):
            email = f"private{i + 1}@madrasti.online"
            u = await _ensure_user(db, email, name)
            db.add(
                TutorProfile(
                    user_id=u.id,
                    display_name=name,
                    display_name_ar=name,
                    slug=slug,
                    subjects=subjects,
                    bio=f"Independent private tutor — {subjects}. Online and in-person.",
                    city=city,
                    country_code="GB",
                    is_listed=True,
                    is_verified=True,
                    is_featured=i < 2,
                    can_publish_paid=True,
                    rate_from_gbp=Decimal(str(rate)),
                    photo_url=TUTOR_PHOTOS[i],
                    cert_docs_json=json.dumps(
                        [
                            {
                                "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                                "name": "UK passport",
                                "kind": "id",
                                "description": "Photo ID — passport used for identity verification.",
                            },
                            {
                                "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                                "name": "Enhanced DBS",
                                "kind": "dbs",
                                "description": "Enhanced DBS certificate for working with children.",
                            },
                            {
                                "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                                "name": "Quran teaching certificate",
                                "kind": "cert",
                                "description": "Qualification certificate for Quran / Arabic teaching.",
                            },
                        ]
                    ),
                )
            )

        # 20 tutors working in schools (2 per school)
        for i, tname in enumerate(SCHOOL_TUTOR_NAMES):
            org = orgs[i // 2]
            email = f"schooltutor{i + 1}@madrasti.online"
            u = await _ensure_user(db, email, tname)
            db.add(Membership(user_id=u.id, organisation_id=org.id, role=MembershipRole.teacher))
            db.add(
                TutorProfile(
                    user_id=u.id,
                    display_name=tname,
                    display_name_ar=tname,
                    slug=f"school-tutor-{i + 1}",
                    subjects="Arabic,Quran,Islamic Studies",
                    bio=f"Teacher at {org.name}.",
                    city=org.city,
                    country_code="GB",
                    is_listed=True,
                    is_verified=i % 3 != 0,
                    is_featured=False,
                    can_publish_paid=False,
                    rate_from_gbp=Decimal("18.00"),
                    photo_url=TUTOR_PHOTOS[i % len(TUTOR_PHOTOS)],
                    cert_docs_json=json.dumps(
                        [
                            {
                                "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                                "name": "Driving licence",
                                "kind": "id",
                                "description": "Photo ID submitted for school staff records.",
                            },
                            {
                                "url": "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
                                "name": "School safeguarding clearance",
                                "kind": "security",
                                "description": "School safeguarding / security clearance document.",
                            },
                        ]
                    )
                    if i % 2 == 0
                    else None,
                )
            )

        # Keep legacy tutor@ login as private alias
        legacy = await _ensure_user(db, "tutor@madrasti.online", "Ustadh Karim")
        if (await db.execute(select(TutorProfile).where(TutorProfile.user_id == legacy.id))).scalar_one_or_none() is None:
            # link to first private if needed — already created private1; make tutor@ a school-free private too
            db.add(
                TutorProfile(
                    user_id=legacy.id,
                    display_name="Demo Private Tutor",
                    slug="legacy-private-tutor",
                    subjects="Arabic,Quran",
                    city="London",
                    country_code="GB",
                    is_listed=True,
                    is_verified=True,
                    is_featured=True,
                    can_publish_paid=True,
                    rate_from_gbp=Decimal("25.00"),
                    photo_url=TUTOR_PHOTOS[0],
                )
            )

        await _ensure_user(db, "parent@madrasti.online", "Amina Rahman")
        # Attach parent@ to first school as parent if not already via parent1
        parent_login = (await db.execute(select(User).where(User.email == "parent@madrasti.online"))).scalar_one()
        parent_login.full_name = "Amina Rahman"
        existing_m = (
            await db.execute(
                select(Membership).where(
                    Membership.user_id == parent_login.id,
                    Membership.organisation_id == orgs[0].id,
                    Membership.role == MembershipRole.parent,
                )
            )
        ).scalar_one_or_none()
        if existing_m is None:
            db.add(Membership(user_id=parent_login.id, organisation_id=orgs[0].id, role=MembershipRole.parent))

        # 4 pending tutor applications (awaiting admin approval) with full form + docs
        DEMO_PDF = "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf"
        pending_apps = [
            {
                "email": "applicant1@example.com",
                "full_name": "Sara Al-Hassan",
                "subjects": "Quran,Tajweed,Arabic",
                "city": "Birmingham",
                "country_code": "GB",
                "phone": "+44 7700 900101",
                "bio": "I have taught Tajweed for 6 years in weekend madrasahs and online.",
                "form": {
                    "years_experience": 6,
                    "headline": "Tajweed & Quran tutor",
                    "teaching_modes": ["online", "in_person"],
                    "availability": "Evenings and weekends",
                    "dbs_status": "Enhanced DBS held",
                    "qualification": "Ijaza in Tajweed (Hafs)",
                    "rate_from_gbp": 22,
                    "languages": ["Arabic", "English"],
                    "why_join": "Want to reach more families through Madrasti.",
                    "safeguarding_confirmed": True,
                    "terms_accepted": True,
                },
                "docs": [
                    {
                        "url": DEMO_PDF,
                        "name": "UK passport",
                        "kind": "id",
                        "description": "Photo ID submitted with application.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Enhanced DBS certificate",
                        "kind": "dbs",
                        "description": "Current enhanced DBS for working with children.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Tajweed Ijaza",
                        "kind": "cert",
                        "description": "Teaching certificate / Ijaza in Tajweed.",
                    },
                ],
            },
            {
                "email": "applicant2@example.com",
                "full_name": "Yusuf Malik",
                "subjects": "Arabic,Islamic Studies",
                "city": "Manchester",
                "country_code": "GB",
                "phone": "+44 7700 900202",
                "bio": "Arabic language teacher with classroom and 1:1 experience.",
                "form": {
                    "years_experience": 4,
                    "headline": "Arabic & Islamic Studies",
                    "teaching_modes": ["online"],
                    "availability": "Weekday afternoons",
                    "dbs_status": "DBS applied — certificate pending",
                    "qualification": "BA Arabic Studies",
                    "rate_from_gbp": 18,
                    "languages": ["Arabic", "Urdu", "English"],
                    "why_join": "Looking for private tutoring alongside school work.",
                    "safeguarding_confirmed": True,
                    "terms_accepted": True,
                },
                "docs": [
                    {
                        "url": DEMO_PDF,
                        "name": "Driving licence",
                        "kind": "id",
                        "description": "Photo ID.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "BA degree certificate",
                        "kind": "cert",
                        "description": "Arabic Studies degree certificate.",
                    },
                ],
            },
            {
                "email": "applicant3@example.com",
                "full_name": "Fatima Noor",
                "subjects": "Quran,Noorani Qaida",
                "city": "London",
                "country_code": "GB",
                "phone": "+44 7700 900303",
                "bio": "Specialise in beginners and children learning Qaida and short surahs.",
                "form": {
                    "years_experience": 8,
                    "headline": "Qaida & beginner Quran",
                    "teaching_modes": ["online", "in_person"],
                    "availability": "Mornings and early evenings",
                    "dbs_status": "Enhanced DBS held",
                    "qualification": "Certificate in Quran teaching for children",
                    "rate_from_gbp": 20,
                    "languages": ["English", "Bengali"],
                    "why_join": "Want a simple way for parents to book lessons.",
                    "safeguarding_confirmed": True,
                    "terms_accepted": True,
                },
                "docs": [
                    {
                        "url": DEMO_PDF,
                        "name": "Passport",
                        "kind": "id",
                        "description": "Identity document.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Enhanced DBS",
                        "kind": "dbs",
                        "description": "Background check certificate.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Safeguarding certificate",
                        "kind": "security",
                        "description": "Level 2 safeguarding for working with children.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Quran teaching certificate",
                        "kind": "cert",
                        "description": "Certificate for teaching Quran to children.",
                    },
                ],
            },
            {
                "email": "applicant4@example.com",
                "full_name": "Omar Siddiqui",
                "subjects": "Hifz,Quran,Tajweed",
                "city": "Leeds",
                "country_code": "GB",
                "phone": "+44 7700 900404",
                "bio": "Hifz coach for teens and adults; structured revision plans.",
                "form": {
                    "years_experience": 10,
                    "headline": "Hifz & advanced Tajweed",
                    "teaching_modes": ["online"],
                    "availability": "Flexible — evenings preferred",
                    "dbs_status": "Enhanced DBS held",
                    "qualification": "Completed Hifz + teaching diploma",
                    "rate_from_gbp": 28,
                    "languages": ["Arabic", "English", "Urdu"],
                    "why_join": "Ready to take on more Hifz students nationally.",
                    "safeguarding_confirmed": True,
                    "terms_accepted": True,
                },
                "docs": [
                    {
                        "url": DEMO_PDF,
                        "name": "National ID",
                        "kind": "id",
                        "description": "Government photo ID.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Enhanced DBS",
                        "kind": "dbs",
                        "description": "DBS certificate uploaded for approval.",
                    },
                    {
                        "url": DEMO_PDF,
                        "name": "Hifz completion certificate",
                        "kind": "cert",
                        "description": "Proof of Hifz completion and teaching diploma.",
                    },
                ],
            },
        ]
        for row in pending_apps:
            form_blob = {
                **row["form"],
                "email": row["email"],
                "full_name": row["full_name"],
                "subjects": row["subjects"],
                "city": row["city"],
                "country_code": row["country_code"],
                "phone": row["phone"],
                "bio": row["bio"],
            }
            db.add(
                TutorApplication(
                    email=row["email"],
                    full_name=row["full_name"],
                    subjects=row["subjects"],
                    city=row["city"],
                    country_code=row["country_code"],
                    bio=row["bio"],
                    phone=row["phone"],
                    form_json=json.dumps(form_blob),
                    documents_json=json.dumps(row["docs"]),
                    status="pending",
                )
            )

        # Teaching catalog defaults (used by tutor registration + admin Teaching catalog)
        existing_opts = (await db.execute(select(TeachingCatalogOption.id).limit(1))).scalar_one_or_none()
        if existing_opts is None:
            for cat, labels in TEACHING_CATALOG_DEFAULTS:
                for i, label in enumerate(labels):
                    code = (
                        label.lower()
                        .replace("–", "-")
                        .replace("+", "plus")
                        .replace(" ", "-")
                        .replace("/", "-")
                    )
                    db.add(
                        TeachingCatalogOption(
                            category=cat,
                            label=label,
                            code=code[:64],
                            is_active=True,
                            sort_order=(i + 1) * 10,
                        )
                    )

        # Marketplace demo products (if empty)
        demo_products = [
            ("noorani-qaida", "Noorani Qaida", "Iqra Books", "Arabic Books", "5.50", 100),
            ("quran-mushaf", "Quran Mushaf (Madinah)", "Madinah Press", "Quran", "12.00", 50),
        ]
        for slug, name, vendor, category, price, stock in demo_products:
            exists = (await db.execute(select(MarketplaceProduct).where(MarketplaceProduct.slug == slug))).scalar_one_or_none()
            if exists is None:
                db.add(
                    MarketplaceProduct(
                        slug=slug,
                        name=name,
                        vendor=vendor,
                        category=category,
                        price_gbp=Decimal(price),
                        stock=stock,
                        status="Active",
                    )
                )

        await db.commit()
        print(
            f"Seeded: admin={admin.email}, {len(orgs)} schools, "
            f"{len(PARENT_NAMES)} parents, 20 students, "
            f"{len(PRIVATE_TUTORS)} private tutors, {len(SCHOOL_TUTOR_NAMES)} school tutors, "
            f"4 pending tutor applications. "
            f"Password for all: {PASSWORD}"
        )


if __name__ == "__main__":
    asyncio.run(seed())
