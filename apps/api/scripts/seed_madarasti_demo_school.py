"""Seed Arabic demo data for Madarasti Test 02 (organisation 19).

Idempotent: safe to run again. Does not send email.
Run on the API server from apps/api with the service environment.
"""

from __future__ import annotations

import asyncio
import json
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models import (
    AcademicSemester,
    AcademicYear,
    Announcement,
    AttendanceMark,
    AttendanceSession,
    ClassGroup,
    Enrollment,
    FeeInvoice,
    HomeworkAssignment,
    LiveClassSession,
    Membership,
    MembershipRole,
    Organisation,
    SchoolExpense,
    SchoolHoliday,
    SchoolStaffProfile,
    StudentProfile,
    User,
)
from app.models.billing import BillingRate, LiveClassAgreement
from app.modules.school_tools.models import FeeInvoiceMeta, GradeAssessment, GradeMark, ReportComment, TimetableSlot

ORG_ID = 19
MARKER = "بيانات تجريبية"
DEMO_PASSWORD = "MadrastiDemo19!"
YEAR_ID = 6
SEMESTER_ID = 16

PARENTS = [
    ("أحمد محمود", "ahmed.mahmoud@demo.madrasti.test", "07700900001"),
    ("فاطمة الزهراء", "fatima.zahra@demo.madrasti.test", "07700900002"),
    ("خالد العتيبي", "khalid.otaibi@demo.madrasti.test", "07700900003"),
    ("نورة السالم", "noura.salem@demo.madrasti.test", "07700900004"),
    ("يوسف الحربي", "yousef.harbi@demo.madrasti.test", "07700900005"),
    ("مريم القحطاني", "maryam.qahtani@demo.madrasti.test", "07700900006"),
    ("عبدالله الشمري", "abdullah.shamri@demo.madrasti.test", "07700900007"),
]

# first, last, year, parent index, classes: g3 / g4 / quran
STUDENTS = [
    ("عمر", "محمود", "الصف الثالث", 0, ("g3",)),
    ("سارة", "محمود", "الصف الرابع", 0, ("g4", "quran")),
    ("يوسف", "الزهراء", "الصف الثالث", 1, ("g3",)),
    ("مريم", "الزهراء", "الصف الرابع", 1, ("g4", "quran")),
    ("عبدالرحمن", "العتيبي", "الصف الثالث", 2, ("g3",)),
    ("نورة", "العتيبي", "الصف الرابع", 2, ("g4", "quran")),
    ("ليان", "السالم", "الصف الثالث", 3, ("g3",)),
    ("ريان", "الحربي", "الصف الثالث", 4, ("g3",)),
    ("آدم", "القحطاني", "الصف الرابع", 5, ("g4", "quran")),
    ("جنى", "الشمري", "الصف الرابع", 6, ("g4",)),
]

STAFF = [
    ("هدى المنصور", "huda.mansour@demo.madrasti.test", MembershipRole.teacher, "معلمة الصف الثالث", "07700900101"),
    ("سامر الخطيب", "samer.khatib@demo.madrasti.test", MembershipRole.teacher, "معلم الصف الرابع", "07700900102"),
    ("رقية الناصر", "ruqayya.nasser@demo.madrasti.test", MembershipRole.teacher, "معلمة القرآن", "07700900103"),
    ("أمل الدوسري", "amal.dosari@demo.madrasti.test", MembershipRole.assistant, "مساعدة الصف الثالث", "07700900104"),
    ("كريم بن سالم", "karim.salem@demo.madrasti.test", MembershipRole.assistant, "مساعد الصف الرابع والقرآن", "07700900105"),
]

HOLIDAYS = {
    "Autumn half-term": "إجازة منتصف الفصل الأول",
    "Christmas holiday": "إجازة الشتاء",
    "February half-term": "إجازة منتصف الفصل الثاني",
    "Easter holiday": "إجازة الربيع",
    "May half-term": "إجازة منتصف الفصل الثالث",
    "Summer holiday": "الإجازة الصيفية",
}

PAID_PARENTS = {0, 1}


async def user_by_email(db, email: str) -> User | None:
    return (await db.execute(select(User).where(User.email == email))).scalar_one_or_none()


async def ensure_user(db, *, email: str, name: str, phone: str, kind: str) -> User:
    row = await user_by_email(db, email)
    if row is None:
        row = User(
            email=email,
            password_hash=hash_password(DEMO_PASSWORD),
            full_name=name,
            preferred_language="ar",
            phone=phone,
            country_code="GB",
            account_kind=kind,
            is_active=True,
        )
        db.add(row)
        await db.flush()
    else:
        row.full_name = name
        row.preferred_language = "ar"
        row.phone = phone
        row.is_active = True
    return row


async def ensure_membership(db, user_id: int, role: MembershipRole) -> None:
    existing = (
        await db.execute(
            select(Membership).where(
                Membership.user_id == user_id,
                Membership.organisation_id == ORG_ID,
                Membership.role == role,
            )
        )
    ).scalar_one_or_none()
    if existing is None:
        db.add(Membership(user_id=user_id, organisation_id=ORG_ID, role=role))
        await db.flush()


async def ensure_staff_profile(db, user: User, title: str, phone: str, linked: int | None, tasks: list[str] | None) -> None:
    row = (
        await db.execute(
            select(SchoolStaffProfile).where(
                SchoolStaffProfile.organisation_id == ORG_ID,
                SchoolStaffProfile.user_id == user.id,
            )
        )
    ).scalar_one_or_none()
    first, _, last = user.full_name.partition(" ")
    if row is None:
        row = SchoolStaffProfile(organisation_id=ORG_ID, user_id=user.id)
        db.add(row)
    row.first_name = first
    row.last_name = last or first
    row.phone = phone
    row.title = title
    row.country = "المملكة المتحدة"
    row.address = "لندن"
    row.notes = MARKER
    row.linked_teacher_user_id = linked
    row.assistant_tasks_json = json.dumps(tasks, ensure_ascii=False) if tasks else None
    await db.flush()


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        org = await db.get(Organisation, ORG_ID)
        if org is None or org.slug != "madarasti-test-02":
            raise SystemExit("Organisation 19 is not Madarasti Test 02")

        org.name_ar = "مدرسة مدرستي التجريبية"
        org.description = "Arabic demo school for classes, families, fees, and live Quran lessons."
        org.description_ar = "مدرسة تجريبية لعرض الصفوف والعائلات والرسوم وحصص القرآن المباشرة."
        org.city = "لندن"
        org.address = "١٢ شارع النور، لندن"
        org.country_code = "GB"
        org.phone = "02079460019"
        org.email = "daddyservicesltd@gmail.com"

        year = await db.get(AcademicYear, YEAR_ID)
        if year is None or year.organisation_id != ORG_ID:
            raise SystemExit("Academic year 2026/27 is missing")
        year.label = "٢٠٢٦/٢٠٢٧"
        semesters = (
            await db.execute(select(AcademicSemester).where(AcademicSemester.academic_year_id == YEAR_ID))
        ).scalars().all()
        names = {1: "الفصل الأول", 2: "الفصل الثاني", 3: "الفصل الثالث"}
        for sem in semesters:
            sem.name = names.get(sem.sort_order, sem.name)

        holidays = (
            await db.execute(
                select(SchoolHoliday).where(
                    SchoolHoliday.organisation_id == ORG_ID,
                    SchoolHoliday.academic_year_id == YEAR_ID,
                )
            )
        ).scalars().all()
        for holiday in holidays:
            holiday.name = HOLIDAYS.get(holiday.name, holiday.name)

        staff_users: dict[str, User] = {}
        for name, email, role, title, phone in STAFF:
            person = await ensure_user(db, email=email, name=name, phone=phone, kind="school")
            await ensure_membership(db, person.id, role)
            staff_users[email] = person
        await ensure_staff_profile(db, staff_users["huda.mansour@demo.madrasti.test"], "معلمة الصف الثالث", "07700900101", None, None)
        await ensure_staff_profile(db, staff_users["samer.khatib@demo.madrasti.test"], "معلم الصف الرابع", "07700900102", None, None)
        await ensure_staff_profile(db, staff_users["ruqayya.nasser@demo.madrasti.test"], "معلمة القرآن", "07700900103", None, None)
        await ensure_staff_profile(
            db,
            staff_users["amal.dosari@demo.madrasti.test"],
            "مساعدة الصف الثالث",
            "07700900104",
            staff_users["huda.mansour@demo.madrasti.test"].id,
            ["attendance", "homework_check"],
        )
        await ensure_staff_profile(
            db,
            staff_users["karim.salem@demo.madrasti.test"],
            "مساعد الصف الرابع والقرآن",
            "07700900105",
            staff_users["samer.khatib@demo.madrasti.test"].id,
            ["attendance", "homework_check"],
        )

        parents: list[User] = []
        for name, email, phone in PARENTS:
            parent = await ensure_user(db, email=email, name=name, phone=phone, kind="parent")
            await ensure_membership(db, parent.id, MembershipRole.parent)
            parents.append(parent)

        class_specs = {
            "g3": {
                "name": "الصف الثالث — اللغة العربية",
                "year_label": "الصف الثالث",
                "description": "صف اللغة العربية للصف الثالث.",
                "teacher": staff_users["huda.mansour@demo.madrasti.test"],
                "assistant": staff_users["amal.dosari@demo.madrasti.test"],
                "room": "قاعة الياسمين",
                "fees": [180, 180, 160],
            },
            "g4": {
                "name": "الصف الرابع — اللغة العربية",
                "year_label": "الصف الرابع",
                "description": "صف اللغة العربية للصف الرابع.",
                "teacher": staff_users["samer.khatib@demo.madrasti.test"],
                "assistant": staff_users["karim.salem@demo.madrasti.test"],
                "room": "قاعة النخيل",
                "fees": [200, 200, 180],
            },
            "quran": {
                "name": "حلقة القرآن",
                "year_label": "القرآن",
                "description": "حلقة قرآن مباشرة ساعة واحدة كل يوم.",
                "teacher": staff_users["ruqayya.nasser@demo.madrasti.test"],
                "assistant": staff_users["karim.salem@demo.madrasti.test"],
                "room": "القاعة المباشرة",
                "fees": [80, 80, 80],
            },
        }
        classes: dict[str, ClassGroup] = {}
        for key, spec in class_specs.items():
            row = (
                await db.execute(
                    select(ClassGroup).where(
                        ClassGroup.organisation_id == ORG_ID,
                        ClassGroup.academic_year_id == YEAR_ID,
                        ClassGroup.name == spec["name"],
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                row = ClassGroup(organisation_id=ORG_ID, academic_year_id=YEAR_ID, name=spec["name"])
                db.add(row)
                await db.flush()
            row.year_label = spec["year_label"]
            row.description = spec["description"]
            row.teacher_user_id = spec["teacher"].id
            row.teacher_name = spec["teacher"].full_name
            row.assistant_user_id = spec["assistant"].id
            row.assistant_name = spec["assistant"].full_name
            row.room = spec["room"]
            row.capacity = 12
            row.start_date = date(2026, 9, 1)
            row.end_date = date(2027, 7, 17)
            row.semester_fees_json = json.dumps(spec["fees"])
            row.status = "Active"
            classes[key] = row

        students: list[StudentProfile] = []
        for first, last, year_label, parent_index, keys in STUDENTS:
            parent = parents[parent_index]
            full_name = f"{first} {last}"
            row = (
                await db.execute(
                    select(StudentProfile).where(
                        StudentProfile.organisation_id == ORG_ID,
                        StudentProfile.full_name == full_name,
                    )
                )
            ).scalar_one_or_none()
            if row is None:
                row = StudentProfile(organisation_id=ORG_ID, full_name=full_name)
                db.add(row)
                await db.flush()
            row.first_name = first
            row.last_name = last
            row.year_label = year_label
            row.guardian_name = parent.full_name
            row.guardian_email = parent.email
            row.guardian_phone = parent.phone
            row.parent_user_id = parent.id
            row.status = "Active"
            row.country = "المملكة المتحدة"
            row.address = "لندن"
            row.notes = MARKER
            row.date_of_birth = date(2016 if "الثالث" in year_label else 2015, 3, 10 + len(students))
            students.append(row)
            for key in keys:
                exists = (
                    await db.execute(
                        select(Enrollment).where(
                            Enrollment.class_group_id == classes[key].id,
                            Enrollment.student_id == row.id,
                        )
                    )
                ).scalar_one_or_none()
                if exists is None:
                    db.add(Enrollment(class_group_id=classes[key].id, student_id=row.id, status="Active"))
                else:
                    exists.status = "Active"

        await db.flush()

        # Attendance for the last school days, including today.
        days = [date(2026, 12, 16), date(2026, 12, 17), date(2026, 12, 18), date(2026, 12, 21), date(2026, 12, 22), date(2026, 12, 23)]
        for key, group in classes.items():
            enrolled = [s for s, spec in zip(students, STUDENTS) if key in spec[4]]
            for day in days:
                session = (
                    await db.execute(
                        select(AttendanceSession).where(
                            AttendanceSession.class_group_id == group.id,
                            AttendanceSession.session_date == day,
                        )
                    )
                ).scalar_one_or_none()
                if session is None:
                    session = AttendanceSession(
                        class_group_id=group.id,
                        session_date=day,
                        status="Taken",
                        taken_by=group.teacher_name,
                    )
                    db.add(session)
                    await db.flush()
                for index, student in enumerate(enrolled):
                    mark = (
                        await db.execute(
                            select(AttendanceMark).where(
                                AttendanceMark.session_id == session.id,
                                AttendanceMark.student_id == student.id,
                            )
                        )
                    ).scalar_one_or_none()
                    status = "present"
                    note = None
                    if day == date(2026, 12, 22) and index == 0:
                        status = "late"
                        note = "تأخر بسبب المواصلات"
                    if day == date(2026, 12, 18) and index == 1:
                        status = "absent"
                        note = "غياب بعذر مرضي"
                    if mark is None:
                        db.add(AttendanceMark(session_id=session.id, student_id=student.id, status=status, note=note))

        fee_plan = {"g3": Decimal("180.00"), "g4": Decimal("200.00"), "quran": Decimal("80.00")}
        fee_label = {"g3": "رسوم الصف الثالث — الفصل الأول", "g4": "رسوم الصف الرابع — الفصل الأول", "quran": "رسوم حلقة القرآن — الفصل الأول"}
        seq = 1
        for student, spec in zip(students, STUDENTS):
            parent_index = spec[3]
            parent = parents[parent_index]
            for key in spec[4]:
                invoice_no = f"DEMO-19-{seq:03d}"
                seq += 1
                invoice = (
                    await db.execute(select(FeeInvoice).where(FeeInvoice.invoice_no == invoice_no))
                ).scalar_one_or_none()
                paid = parent_index in PAID_PARENTS
                if invoice is None:
                    invoice = FeeInvoice(
                        organisation_id=ORG_ID,
                        invoice_no=invoice_no,
                        family_name=parent.full_name,
                        payer_email=parent.email,
                        student_name=student.full_name,
                        student_id=student.id,
                        description=fee_label[key],
                        amount_gbp=fee_plan[key],
                        currency="gbp",
                        due_on=date(2027, 1, 15),
                        status="Paid" if paid else "Due",
                    )
                    db.add(invoice)
                    await db.flush()
                invoice.family_name = parent.full_name
                invoice.payer_email = parent.email
                invoice.student_name = student.full_name
                invoice.student_id = student.id
                invoice.description = fee_label[key]
                invoice.amount_gbp = fee_plan[key]
                invoice.currency = "gbp"
                invoice.due_on = date(2027, 1, 15)
                invoice.status = "Paid" if paid else "Due"
                invoice.payment_provider = "bank" if paid else None
                invoice.payment_ref = f"DEMO-PAID-{invoice_no}" if paid else None
                invoice.paid_at = datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc) if paid else None
                invoice.receipt_no = f"RCP-19-{invoice_no[-3:]}" if paid else None
                invoice.notes = MARKER
                meta = (
                    await db.execute(select(FeeInvoiceMeta).where(FeeInvoiceMeta.invoice_id == invoice.id))
                ).scalar_one_or_none()
                if meta is None:
                    db.add(
                        FeeInvoiceMeta(
                            invoice_id=invoice.id,
                            class_group_id=classes[key].id,
                            semester_id=SEMESTER_ID,
                            batch_ref="DEMO-19-S1",
                        )
                    )

        # Timetable
        slots = [
            (classes["g3"], 0, "16:00", "17:00", "اللغة العربية"),
            (classes["g3"], 2, "16:00", "17:00", "اللغة العربية"),
            (classes["g4"], 1, "16:00", "17:00", "اللغة العربية"),
            (classes["g4"], 3, "16:00", "17:00", "اللغة العربية"),
        ]
        for weekday in range(7):
            slots.append((classes["quran"], weekday, "17:00", "18:00", "القرآن الكريم"))
        for group, weekday, start, end, subject in slots:
            exists = (
                await db.execute(
                    select(TimetableSlot).where(
                        TimetableSlot.organisation_id == ORG_ID,
                        TimetableSlot.class_group_id == group.id,
                        TimetableSlot.weekday == weekday,
                        TimetableSlot.start_time == start,
                    )
                )
            ).scalar_one_or_none()
            if exists is None:
                db.add(
                    TimetableSlot(
                        organisation_id=ORG_ID,
                        class_group_id=group.id,
                        weekday=weekday,
                        start_time=start,
                        end_time=end,
                        subject=subject,
                        teacher_name=group.teacher_name,
                        room=group.room,
                    )
                )

        assessments = [
            (classes["g3"], "قراءة سورة قصيرة", "القرآن", staff_users["huda.mansour@demo.madrasti.test"]),
            (classes["g3"], "إملاء كلمات الصف الثالث", "اللغة العربية", staff_users["huda.mansour@demo.madrasti.test"]),
            (classes["g4"], "فهم نص قصير", "اللغة العربية", staff_users["samer.khatib@demo.madrasti.test"]),
            (classes["quran"], "تسميع سورة الفاتحة", "القرآن", staff_users["ruqayya.nasser@demo.madrasti.test"]),
        ]
        scores = [9, 8, 7, 10, 6]
        for group, title, subject, teacher in assessments:
            assessment = (
                await db.execute(
                    select(GradeAssessment).where(
                        GradeAssessment.organisation_id == ORG_ID,
                        GradeAssessment.class_group_id == group.id,
                        GradeAssessment.title == title,
                    )
                )
            ).scalar_one_or_none()
            if assessment is None:
                assessment = GradeAssessment(
                    organisation_id=ORG_ID,
                    class_group_id=group.id,
                    semester_id=SEMESTER_ID,
                    title=title,
                    subject=subject,
                    kind="oral" if subject == "القرآن" else "test",
                    max_score=Decimal("10"),
                    assessed_on=date(2026, 12, 15),
                    published=True,
                    created_by_user_id=teacher.id,
                )
                db.add(assessment)
                await db.flush()
            enrolled = (
                await db.execute(
                    select(Enrollment.student_id).where(
                        Enrollment.class_group_id == group.id,
                        Enrollment.status == "Active",
                    )
                )
            ).scalars().all()
            for index, student_id in enumerate(enrolled):
                mark = (
                    await db.execute(
                        select(GradeMark).where(
                            GradeMark.assessment_id == assessment.id,
                            GradeMark.student_id == student_id,
                        )
                    )
                ).scalar_one_or_none()
                if mark is None:
                    db.add(
                        GradeMark(
                            assessment_id=assessment.id,
                            student_id=student_id,
                            score=Decimal(scores[index % len(scores)]),
                            comment="أداء جيد",
                        )
                    )

        for student, spec in zip(students, STUDENTS):
            comment = (
                await db.execute(
                    select(ReportComment).where(
                        ReportComment.student_id == student.id,
                        ReportComment.semester_id == SEMESTER_ID,
                    )
                )
            ).scalar_one_or_none()
            if comment is None:
                db.add(
                    ReportComment(
                        organisation_id=ORG_ID,
                        student_id=student.id,
                        semester_id=SEMESTER_ID,
                        comment=f"{student.full_name} يتقدم بثبات في {spec[2]}.",
                        author_name="إدارة المدرسة",
                    )
                )

        homework = [
            (classes["g3"], "واجب القراءة: الدرس الرابع", "اقرأ الدرس بصوت واضح ثم اكتب ثلاث كلمات جديدة.", staff_users["huda.mansour@demo.madrasti.test"]),
            (classes["g4"], "واجب التعبير: يوم في المدرسة", "اكتب فقرة قصيرة عن يومك في المدرسة.", staff_users["samer.khatib@demo.madrasti.test"]),
            (classes["quran"], "حفظ الآيات ١–٥ من سورة الملك", "احفظ الآيات وسمّعها في الحصة القادمة.", staff_users["ruqayya.nasser@demo.madrasti.test"]),
        ]
        for group, title, instructions, teacher in homework:
            exists = (
                await db.execute(
                    select(HomeworkAssignment).where(
                        HomeworkAssignment.organisation_id == ORG_ID,
                        HomeworkAssignment.class_group_id == group.id,
                        HomeworkAssignment.title == title,
                    )
                )
            ).scalar_one_or_none()
            if exists is None:
                db.add(
                    HomeworkAssignment(
                        organisation_id=ORG_ID,
                        class_group_id=group.id,
                        title=title,
                        instructions=instructions,
                        due_on=date(2026, 12, 28),
                        submission_type="none",
                        status="Published",
                        created_by_user_id=teacher.id,
                    )
                )

        announcements = [
            ("بدء حلقة القرآن اليومية", "تبدأ حلقة القرآن كل يوم من الساعة الخامسة حتى السادسة مساءً. الحصة ساعة واحدة."),
            ("مواعيد الفصل الأول", "ينتهي الفصل الأول في ١٩ ديسمبر، ويبدأ الفصل الثاني في ٥ يناير."),
        ]
        for index, (title, body) in enumerate(announcements):
            exists = (
                await db.execute(
                    select(Announcement).where(Announcement.organisation_id == ORG_ID, Announcement.title == title)
                )
            ).scalar_one_or_none()
            if exists is None:
                db.add(
                    Announcement(
                        organisation_id=ORG_ID,
                        title=title,
                        body=body,
                        author_name="إدارة المدرسة",
                        status="Published" if index == 0 else "Hidden",
                    )
                )

        expense = (
            await db.execute(select(SchoolExpense).where(SchoolExpense.expense_no == "EXP-DEMO-19-001"))
        ).scalar_one_or_none()
        if expense is None:
            db.add(
                SchoolExpense(
                    organisation_id=ORG_ID,
                    expense_no="EXP-DEMO-19-001",
                    expense_on=date(2026, 12, 5),
                    category="Supplies",
                    payee="مكتبة النور",
                    description="شراء دفاتر وأقلام لصفوف العربية",
                    amount=Decimal("46.50"),
                    currency="gbp",
                    payment_method="Bank transfer",
                    reference="DEMO-EXP-19",
                    notes=MARKER,
                    created_by_user_id=125,
                )
            )

        agreement = (
            await db.execute(select(LiveClassAgreement).where(LiveClassAgreement.organisation_id == ORG_ID))
        ).scalar_one_or_none()
        if agreement is None:
            db.add(LiveClassAgreement(organisation_id=ORG_ID, agreed_by_user_id=125, status="active"))
        else:
            agreement.status = "active"
            agreement.cancel_on = None
            agreement.agreed_by_user_id = 125

        rate = (await db.execute(select(BillingRate).where(BillingRate.code == "live_class_hour"))).scalar_one_or_none()
        if rate is not None and rate.description == "Charged from class start to class end. A started hour counts as one hour.":
            rate.description = "A class counts after it has been running for 8 minutes. A started hour counts as one hour."

        quran = classes["quran"]
        host = staff_users["ruqayya.nasser@demo.madrasti.test"]
        # Completed daily hours this month, plus one short class that must not bill,
        # and one 12-minute class that bills as a started hour.
        for day in range(1, 23):
            start = datetime(2026, 12, day, 17, 0, tzinfo=timezone.utc)
            await ensure_session(
                db,
                room=f"demo19-quran-{day:02d}",
                title="حلقة القرآن اليومية",
                group=quran,
                host=host,
                start=start,
                end=start + timedelta(hours=1),
                status="ended",
            )
        short = datetime(2026, 12, 22, 15, 0, tzinfo=timezone.utc)
        await ensure_session(
            db,
            room="demo19-quran-short",
            title="حصة قصيرة أقل من ٨ دقائق",
            group=quran,
            host=host,
            start=short,
            end=short + timedelta(minutes=5),
            status="ended",
        )
        counted = datetime(2026, 12, 22, 15, 20, tzinfo=timezone.utc)
        await ensure_session(
            db,
            room="demo19-quran-twelve",
            title="حصة بدأت واحتُسبت بعد ٨ دقائق",
            group=quran,
            host=host,
            start=counted,
            end=counted + timedelta(minutes=12),
            status="ended",
        )
        morning = datetime(2026, 12, 23, 9, 0, tzinfo=timezone.utc)
        await ensure_session(
            db,
            room="demo19-quran-today",
            title="حلقة القرآن — صباح اليوم",
            group=quran,
            host=host,
            start=morning,
            end=morning + timedelta(hours=1),
            status="ended",
        )
        for day in range(23, 32):
            start = datetime(2026, 12, day, 17, 0, tzinfo=timezone.utc)
            await ensure_session(
                db,
                room=f"demo19-quran-next-{day:02d}",
                title="حلقة القرآن اليومية",
                group=quran,
                host=host,
                start=start,
                end=None,
                status="scheduled",
                scheduled=start,
            )

        await db.commit()
        print("seeded organisation", ORG_ID)


async def ensure_session(db, *, room, title, group, host, start, end, status, scheduled=None) -> None:
    row = (await db.execute(select(LiveClassSession).where(LiveClassSession.room_name == room))).scalar_one_or_none()
    if row is None:
        row = LiveClassSession(room_name=room, organisation_id=ORG_ID)
        db.add(row)
    row.title = title
    row.class_group_id = group.id
    row.host_user_id = host.id
    row.host_name = host.full_name
    row.delivery_mode = "online"
    row.status = status
    row.provider = "livekit"
    row.scheduled_start = scheduled or start
    row.started_at = None if status == "scheduled" else start
    row.ended_at = end
    await db.flush()


if __name__ == "__main__":
    asyncio.run(seed())
