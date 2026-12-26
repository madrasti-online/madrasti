"""Built-in system emails (bilingual) + admin overrides.

Each template has English and Arabic copy: subject, heading, body, button, note.
Body text: blank line = new paragraph, **bold**, links are clickable, {{variable}} fills in.
A paragraph whose variables are all empty is dropped. A paragraph that starts with
`[if some_var]` is only shown when `some_var` has a value.
Admins can edit any field per language, switch a template off, change its language
(both / en / ar) or its from-mailbox; edits live in `email_template_overrides`.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.services.email_layout import (
    AUTO_DIR,
    LAYOUT_MARKER,
    Section,
    esc,
    html_to_text,
    inline_markup,
    render_email,
    render_text,
    wrap_html_fragment,
)

FIELDS = ("subject", "heading", "body", "button", "note", "html")
LANGS = ("both", "en", "ar")
_FULL_DOC_RE = re.compile(r"(?is)^\s*(?:<!doctype\b|<html\b)|madrasti-layout:v2")

CATEGORIES: list[dict[str, str]] = [
    {"id": "account", "en": "Accounts & sign-in", "ar": "الحسابات وتسجيل الدخول"},
    {"id": "school", "en": "Schools & staff", "ar": "المدارس والموظفون"},
    {"id": "family", "en": "Parents & families", "ar": "أولياء الأمور والعائلات"},
    {"id": "payments", "en": "Fees & payments", "ar": "الرسوم والمدفوعات"},
    {"id": "classes", "en": "Tutors, classes & meetings", "ar": "المعلمون والصفوف واللقاءات"},
    {"id": "marketplace", "en": "Shop orders", "ar": "طلبات المتجر"},
    {"id": "platform", "en": "Platform messages", "ar": "رسائل المنصة"},
]

ROLE_AR = {
    "teacher": "معلّم",
    "assistant": "مساعد معلّم",
    "school_manager": "مدير المدرسة",
    "accountant": "محاسب",
    "school_admin": "مسؤول المدرسة",
    "parent": "ولي أمر",
    "student": "طالب",
}

_LINK_HINT = {
    "en": "If the button does not work, copy this link into your browser:",
    "ar": "إذا لم يعمل الزر، انسخ هذا الرابط وافتحه في المتصفح:",
}
_VAR = re.compile(r"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}")
_IF = re.compile(r"^\[if\s+([a-zA-Z0-9_]+)\]\s*", re.I)


@dataclass(frozen=True)
class Tpl:
    key: str
    category: str
    name: str
    name_ar: str
    audience: str
    trigger: str
    mailbox: str
    en: dict[str, str]
    ar: dict[str, str]
    button_var: str = ""
    facts: tuple[tuple[str, str, str], ...] = ()
    code_var: str = ""
    code_label: tuple[str, str] = ("", "")
    image_var: str = ""
    sample: dict[str, str] = field(default_factory=dict)


def _t(**kw: Any) -> Tpl:
    return Tpl(**kw)


_SAMPLE_PERSON = {"name": "Aisha Rahman", "email": "aisha@example.com"}

TEMPLATES: list[Tpl] = [
    # ------------------------------------------------------------------ account
    _t(
        key="password_reset",
        category="account",
        name="Password reset link",
        name_ar="رابط إعادة تعيين كلمة المرور",
        audience="Any user",
        trigger="User presses “Forgot password”",
        mailbox="noreply",
        button_var="reset_url",
        sample={**_SAMPLE_PERSON, "reset_url": "https://madrasti.online/reset-password?token=sample", "minutes": "60"},
        en={
            "subject": "Reset your Madrasti password",
            "heading": "Reset your password",
            "body": "Hello {{name}},\n\nWe received a request to reset the password for **{{email}}**. Press the button below to choose a new password.\n\nThe link works for {{minutes}} minutes and only once.",
            "button": "Choose a new password",
            "note": "Did not ask for this? Ignore this email — your password stays the same.",
        },
        ar={
            "subject": "إعادة تعيين كلمة المرور في مدرستي",
            "heading": "إعادة تعيين كلمة المرور",
            "body": "مرحباً {{name}}،\n\nوصلنا طلب لإعادة تعيين كلمة المرور للحساب **{{email}}**. اضغط على الزر أدناه لاختيار كلمة مرور جديدة.\n\nيعمل الرابط لمدة {{minutes}} دقيقة ولمرة واحدة فقط.",
            "button": "اختيار كلمة مرور جديدة",
            "note": "لم تطلب ذلك؟ تجاهل هذه الرسالة ولن تتغير كلمة المرور.",
        },
    ),
    _t(
        key="password_changed",
        category="account",
        name="Password changed",
        name_ar="تم تغيير كلمة المرور",
        audience="Any user",
        trigger="After a password reset is completed",
        mailbox="noreply",
        button_var="login_url",
        sample={**_SAMPLE_PERSON},
        en={
            "subject": "Your Madrasti password was changed",
            "heading": "Password changed",
            "body": "Hello {{name}},\n\nThe password for **{{email}}** was just changed. You can now sign in with your new password.",
            "button": "Sign in",
            "note": "If you did not do this, reset your password straight away and contact {{support_email}}.",
        },
        ar={
            "subject": "تم تغيير كلمة المرور في مدرستي",
            "heading": "تم تغيير كلمة المرور",
            "body": "مرحباً {{name}}،\n\nتم الآن تغيير كلمة المرور للحساب **{{email}}**. يمكنك تسجيل الدخول بكلمة المرور الجديدة.",
            "button": "تسجيل الدخول",
            "note": "إذا لم تقم بذلك، أعد تعيين كلمة المرور فوراً وتواصل معنا على {{support_email}}.",
        },
    ),
    _t(
        key="tutor_application_received",
        category="account",
        name="Tutor application received",
        name_ar="تم استلام طلب المعلّم",
        audience="Tutor applicant",
        trigger="Someone submits the tutor application form",
        mailbox="hello",
        sample={**_SAMPLE_PERSON},
        en={
            "subject": "We received your tutor application",
            "heading": "Thank you for applying",
            "body": "Hello {{name}},\n\nThank you for applying to teach on Madrasti. Our team is reviewing your details and documents.\n\nWe will email you at **{{email}}** as soon as a decision is made — usually within a few working days.",
            "button": "",
            "note": "",
        },
        ar={
            "subject": "استلمنا طلبك للتدريس في مدرستي",
            "heading": "شكراً لتقديم طلبك",
            "body": "مرحباً {{name}}،\n\nشكراً لتقديمك طلب التدريس في مدرستي. يقوم فريقنا الآن بمراجعة بياناتك ووثائقك.\n\nسنراسلك على **{{email}}** فور اتخاذ القرار، وعادةً خلال أيام عمل قليلة.",
            "button": "",
            "note": "",
        },
    ),
    _t(
        key="tutor_approved",
        category="account",
        name="Tutor application approved",
        name_ar="تمت الموافقة على طلب المعلّم",
        audience="Tutor",
        trigger="Admin approves a tutor application",
        mailbox="hello",
        button_var="action_url",
        sample={**_SAMPLE_PERSON, "action_url": "https://madrasti.online/reset-password?token=sample"},
        en={
            "subject": "✅ Welcome to Madrasti — your tutor account is approved 🎉",
            "heading": "You are approved, {{name}}!",
            "body": "Congratulations — your tutor application has been approved and your profile is now verified on Madrasti.\n\nYour sign-in email is **{{email}}**.\n\nPress the button to get started, then complete your profile, add your classes and start receiving bookings.",
            "button": "Get started",
            "note": "",
        },
        ar={
            "subject": "✅ أهلاً بك في مدرستي — تمت الموافقة على حساب المعلّم 🎉",
            "heading": "تمت الموافقة على طلبك يا {{name}}!",
            "body": "مبارك — تمت الموافقة على طلبك للتدريس وأصبح ملفك موثّقاً في مدرستي.\n\nبريد تسجيل الدخول الخاص بك: **{{email}}**\n\nاضغط على الزر للبدء، ثم أكمل ملفك الشخصي وأضف صفوفك وابدأ باستقبال الحجوزات.",
            "button": "ابدأ الآن",
            "note": "",
        },
    ),
    _t(
        key="tutor_application_rejected",
        category="account",
        name="Tutor application not approved",
        name_ar="لم تتم الموافقة على طلب المعلّم",
        audience="Tutor applicant",
        trigger="Admin rejects a tutor application",
        mailbox="hello",
        sample={**_SAMPLE_PERSON, "note": "Please upload a clear copy of your teaching certificate and apply again."},
        en={
            "subject": "Update on your Madrasti tutor application",
            "heading": "About your application",
            "body": "Hello {{name}},\n\nThank you for your interest in teaching on Madrasti. We are not able to approve your application at this time.\n\nNote from our team: {{note}}\n\nYou are welcome to apply again once the points above are addressed.",
            "button": "",
            "note": "Questions? Reply to {{support_email}}.",
        },
        ar={
            "subject": "بخصوص طلبك للتدريس في مدرستي",
            "heading": "بخصوص طلبك",
            "body": "مرحباً {{name}}،\n\nشكراً لاهتمامك بالتدريس في مدرستي. لا يمكننا الموافقة على طلبك في الوقت الحالي.\n\nملاحظة من فريقنا: {{note}}\n\nيسعدنا أن تقدّم طلباً جديداً بعد معالجة النقاط أعلاه.",
            "button": "",
            "note": "لأي استفسار راسلنا على {{support_email}}.",
        },
    ),
    _t(
        key="listing_claim_rejected",
        category="account",
        name="Listing claim not approved",
        name_ar="لم تتم الموافقة على طلب المطالبة بالصفحة",
        audience="School / tutor claiming a listing",
        trigger="Admin rejects a listing claim",
        mailbox="hello",
        sample={**_SAMPLE_PERSON, "listing_name": "Al-Noor Quran School", "note": "We could not verify that you represent this school."},
        en={
            "subject": "Update on your claim for {{listing_name}}",
            "heading": "About your listing claim",
            "body": "Hello {{name}},\n\nWe reviewed your request to manage **{{listing_name}}** on Madrasti and could not approve it.\n\nNote from our team: {{note}}",
            "button": "",
            "note": "If you think this is a mistake, contact {{support_email}} with proof that you represent this listing.",
        },
        ar={
            "subject": "بخصوص طلب إدارة صفحة {{listing_name}}",
            "heading": "بخصوص طلب المطالبة بالصفحة",
            "body": "مرحباً {{name}}،\n\nراجعنا طلبك لإدارة صفحة **{{listing_name}}** في مدرستي ولم نتمكن من الموافقة عليه.\n\nملاحظة من فريقنا: {{note}}",
            "button": "",
            "note": "إذا كنت ترى أن هناك خطأ، راسلنا على {{support_email}} مع ما يثبت تمثيلك لهذه الجهة.",
        },
    ),
    _t(
        key="listing_verified",
        category="account",
        name="Tutor listing claim approved",
        name_ar="تمت الموافقة على المطالبة بصفحة المعلّم",
        audience="Tutor",
        trigger="Admin approves a tutor listing claim",
        mailbox="hello",
        button_var="login_url",
        sample={**_SAMPLE_PERSON, "listing_name": "Ustadh Omar — Quran tutor"},
        en={
            "subject": "Your listing {{listing_name}} is verified",
            "heading": "Your listing is verified",
            "body": "Hello {{name}},\n\nGood news — your claim for **{{listing_name}}** was approved. The profile is now verified and you can publish paid classes.",
            "button": "Open my dashboard",
            "note": "",
        },
        ar={
            "subject": "تم توثيق صفحتك {{listing_name}}",
            "heading": "تم توثيق صفحتك",
            "body": "مرحباً {{name}}،\n\nأخبار سعيدة — تمت الموافقة على طلبك لإدارة صفحة **{{listing_name}}**. أصبحت الصفحة موثّقة ويمكنك الآن نشر صفوف مدفوعة.",
            "button": "فتح لوحة التحكم",
            "note": "",
        },
    ),
    _t(
        key="school_welcome",
        category="school",
        name="School registration welcome",
        name_ar="ترحيب بتسجيل المدرسة",
        audience="School admin",
        trigger="A school registers on Madrasti",
        mailbox="hello",
        button_var="action_url",
        sample={
            **_SAMPLE_PERSON,
            "school_name": "Al-Noor Quran School",
            "action_url": "https://madrasti.online/dashboard/settings",
        },
        en={
            "subject": "Welcome to Madrasti — {{school_name}} is registered",
            "heading": "Welcome, {{name}}",
            "body": "Hello {{name}},\n\nThank you for registering **{{school_name}}** on Madrasti. Your school account is ready, and the school is **not public yet**.\n\nSign in with **{{email}}** and open the school profile. Add the logo, cover, photos, description, address, opening hours, and the other school details.\n\nWhen the profile is ready, submit it for approval. An admin will review it. Approval does not publish the school.\n\nWe will email you when the review is finished. After approval you can add classes and lessons, then publish the school yourself.",
            "button": "Open school profile",
            "note": "Questions? Reply to {{support_email}}.",
        },
        ar={
            "subject": "أهلاً بك في مدرستي — تم تسجيل {{school_name}}",
            "heading": "أهلاً بك يا {{name}}",
            "body": "مرحباً {{name}}،\n\nشكراً لتسجيل **{{school_name}}** في مدرستي. حساب المدرسة جاهز، والمدرسة **ليست ظاهرة للعامة بعد**.\n\nسجّل الدخول باستخدام **{{email}}** وافتح ملف المدرسة. أضف الشعار وصورة الغلاف والصور والوصف والعنوان وساعات العمل وبقية بيانات المدرسة.\n\nعندما يصبح الملف جاهزاً، أرسله للموافقة. سيراجعه أحد المشرفين. الموافقة لا تعني نشر المدرسة.\n\nسنراسلك عند انتهاء المراجعة. بعد الموافقة يمكنك إضافة الصفوف والدروس، ثم تنشر المدرسة بنفسك.",
            "button": "فتح ملف المدرسة",
            "note": "لأي استفسار راسلنا على {{support_email}}.",
        },
    ),
    _t(
        key="school_approved",
        category="school",
        name="School approved",
        name_ar="تمت الموافقة على المدرسة",
        audience="School admin",
        trigger="Admin approves a school application",
        mailbox="hello",
        button_var="action_url",
        sample={
            **_SAMPLE_PERSON,
            "school_name": "Al-Noor Quran School",
            "action_url": "https://madrasti.online/dashboard",
        },
        en={
            "subject": "🎉 {{school_name}} is approved — you can set up and publish ✅",
            "heading": "Your school is approved",
            "body": "Hello {{name}},\n\n**{{school_name}}** has been approved. The school is still not public.\n\nSign in with **{{email}}** and finish the setup.\n\n1. Add the subjects and days the school teaches.\n\n2. Add the description, images, and other school details families should see.\n\n3. Website listing and announcements are free. Other tools open from Modules after you subscribe.\n\nWhen the school is ready, press **Publish** at the top of the dashboard.\n\nYou can unpublish the school at any time from the same place. Unpublishing hides the public page until you publish again.",
            "button": "Open dashboard",
            "note": "",
        },
        ar={
            "subject": "🎉 تمت الموافقة على {{school_name}} — يمكنك الإعداد والنشر ✅",
            "heading": "تمت الموافقة على مدرستك",
            "body": "مرحباً {{name}}،\n\nتمت الموافقة على **{{school_name}}**. المدرسة ما زالت غير ظاهرة للعامة.\n\nسجّل الدخول باستخدام **{{email}}** وأكمل الإعداد.\n\n1. أضف المواد والأيام التي تدرّسها المدرسة.\n\n2. أضف الوصف والصور وبقية بيانات المدرسة التي ينبغي أن تراها العائلات.\n\n3. ظهور المدرسة والإعلانات على الموقع مجاني. الأدوات الأخرى تُفتح من صفحة الوحدات بعد الاشتراك.\n\nعندما تكون المدرسة جاهزة، اضغط **نشر** أعلى لوحة التحكم.\n\nيمكنك إلغاء نشر المدرسة في أي وقت من المكان نفسه. إلغاء النشر يخفي الصفحة العامة حتى تنشرها مرة أخرى.",
            "button": "فتح لوحة التحكم",
            "note": "",
        },
    ),
    # ------------------------------------------------------------------ school
    _t(
        key="staff_invite",
        category="school",
        name="Staff invite",
        name_ar="دعوة موظف",
        audience="Teacher / school staff",
        trigger="School adds or invites a staff member",
        mailbox="hello",
        button_var="invite_url",
        code_var="invite_code",
        code_label=("Invite code", "رمز الدعوة"),
        image_var="qr_url",
        sample={
            **_SAMPLE_PERSON,
            "school_name": "Al-Noor Quran School",
            "role": "teacher",
            "invite_url": "https://madrasti.online/invite/teacher?code=AB12CD",
            "invite_code": "AB12CD",
            "message": "Welcome to the team!",
        },
        en={
            "subject": "Join {{school_name}} on Madrasti",
            "heading": "You are invited to join {{school_name}}",
            "body": "Hello {{name}},\n\n**{{school_name}}** has invited you to join its team on Madrasti as **{{role}}**.\n\nOpen the invite and sign in — or create your account — with **{{email}}** so your staff account is linked to the school.\n\n{{message}}",
            "button": "Accept invite",
            "note": "This is a school account. Private tutoring on Madrasti needs a different email address.",
        },
        ar={
            "subject": "انضم إلى {{school_name}} في مدرستي",
            "heading": "دعوة للانضمام إلى {{school_name}}",
            "body": "مرحباً {{name}}،\n\nدعتك **{{school_name}}** للانضمام إلى فريقها في مدرستي بصفة **{{role_ar}}**.\n\nافتح الدعوة وسجّل الدخول — أو أنشئ حسابك — باستخدام **{{email}}** ليتم ربط حسابك بالمدرسة.\n\n{{message}}",
            "button": "قبول الدعوة",
            "note": "هذا حساب مدرسي. التدريس الخاص في مدرستي يحتاج إلى بريد إلكتروني مختلف.",
        },
    ),
    _t(
        key="enrol_interest",
        category="school",
        name="New enrolment enquiry (to school)",
        name_ar="استفسار تسجيل جديد (للمدرسة)",
        audience="School office",
        trigger="A visitor sends “I want to enrol” from the school page",
        mailbox="noreply",
        button_var="dashboard_url",
        facts=(
            ("requester_name", "Name", "الاسم"),
            ("requester_email", "Email", "البريد الإلكتروني"),
            ("requester_mobile", "Mobile", "الجوال"),
            ("preferred_contact", "Preferred contact", "طريقة التواصل المفضلة"),
            ("note", "Message", "الرسالة"),
        ),
        sample={
            "school_name": "Al-Noor Quran School",
            "requester_name": "Yusuf Ali",
            "requester_email": "yusuf@example.com",
            "requester_mobile": "+44 7700 900123",
            "preferred_contact": "WhatsApp",
            "note": "Two children, ages 7 and 9.",
        },
        en={
            "subject": "New enrolment enquiry — {{requester_name}}",
            "heading": "New enrolment enquiry",
            "body": "Someone is interested in joining **{{school_name}}**. Please contact them soon.",
            "button": "Open dashboard",
            "note": "",
        },
        ar={
            "subject": "استفسار تسجيل جديد — {{requester_name}}",
            "heading": "استفسار تسجيل جديد",
            "body": "هناك شخص مهتم بالانضمام إلى **{{school_name}}**. يرجى التواصل معه قريباً.",
            "button": "فتح لوحة التحكم",
            "note": "",
        },
    ),
    _t(
        key="activity_registration_new",
        category="school",
        name="New activity registration (to school)",
        name_ar="تسجيل جديد في نشاط (للمدرسة)",
        audience="School office",
        trigger="A parent registers a child for a club / activity",
        mailbox="noreply",
        button_var="url",
        facts=(
            ("activity", "Activity", "النشاط"),
            ("student_name", "Student", "الطالب"),
            ("parent_name", "Parent", "ولي الأمر"),
            ("status", "Status", "الحالة"),
        ),
        sample={"school_name": "Al-Noor Quran School", "activity": "Summer Quran camp", "student_name": "Maryam", "parent_name": "Aisha Rahman", "status": "Pending"},
        en={
            "subject": "New registration: {{activity}}",
            "heading": "New activity registration",
            "body": "A parent registered a child for **{{activity}}**. Review it in your dashboard.",
            "button": "Review registrations",
            "note": "",
        },
        ar={
            "subject": "تسجيل جديد: {{activity}}",
            "heading": "تسجيل جديد في نشاط",
            "body": "قام أحد أولياء الأمور بتسجيل طفله في **{{activity}}**. راجع التسجيل من لوحة التحكم.",
            "button": "مراجعة التسجيلات",
            "note": "",
        },
    ),
    # ------------------------------------------------------------------ family
    _t(
        key="parent_invite",
        category="family",
        name="Parent invite",
        name_ar="دعوة ولي أمر",
        audience="Parent",
        trigger="School adds a student / invites a parent",
        mailbox="hello",
        button_var="invite_url",
        code_var="invite_code",
        code_label=("Invite code", "رمز الدعوة"),
        image_var="qr_url",
        facts=(("children", "Student", "الطالب"),),
        sample={
            **_SAMPLE_PERSON,
            "school_name": "Al-Noor Quran School",
            "children": "Maryam Rahman",
            "invite_url": "https://madrasti.online/invite/parent?code=PX93KQ",
            "invite_code": "PX93KQ",
            "qr_url": "https://api.qrserver.com/v1/create-qr-code/?size=280x280&data=https%3A%2F%2Fmadrasti.online%2Finvite%2Fparent%3Fcode%3DPX93KQ",
        },
        en={
            "subject": "Join {{school_name}} on Madrasti",
            "heading": "Follow your child at {{school_name}}",
            "body": "Hello {{name}},\n\n**{{school_name}}** has invited you to join Madrasti as a parent.\n\nCreate your free parent account — or sign in — with **{{email}}** to see classes, timetable, attendance, grades, invoices and messages in one place.\n\n{{message}}",
            "button": "Join as a parent",
            "note": "Please use this same email address so your children appear in your account automatically.",
        },
        ar={
            "subject": "انضم إلى {{school_name}} في مدرستي",
            "heading": "تابع طفلك في {{school_name}}",
            "body": "مرحباً {{name}}،\n\nدعتك **{{school_name}}** للانضمام إلى مدرستي كولي أمر.\n\nأنشئ حسابك المجاني — أو سجّل الدخول — باستخدام **{{email}}** لتتابع الصفوف والجدول والحضور والدرجات والفواتير والرسائل في مكان واحد.\n\n{{message}}",
            "button": "الانضمام كولي أمر",
            "note": "يرجى استخدام نفس البريد الإلكتروني ليظهر أطفالك في حسابك تلقائياً.",
        },
    ),
    _t(
        key="student_invite",
        category="family",
        name="Student login invite",
        name_ar="دعوة دخول الطالب",
        audience="Student",
        trigger="School or parent invites a pupil login for school homework and live classes",
        mailbox="hello",
        button_var="invite_url",
        code_var="invite_code",
        code_label=("Invite code", "رمز الدعوة"),
        sample={
            **_SAMPLE_PERSON,
            "school_name": "Al-Noor Quran School",
            "invite_url": "https://madrasti.online/invite/student?code=ST93KQ",
            "invite_code": "ST93KQ",
        },
        en={
            "subject": "Your student login for {{school_name}}",
            "heading": "Open your school work on Madrasti",
            "body": "Hello {{name}},\n\n**{{school_name}}** has invited you to create a student login on Madrasti.\n\nUse **{{email}}** to open homework, live classes and your learning plan.\n\n{{message}}",
            "button": "Create student login",
            "note": "Ask a parent if you need help. This login is for the student, not the parent account.",
        },
        ar={
            "subject": "دعوة دخول الطالب إلى {{school_name}}",
            "heading": "افتح واجباتك المدرسية على مدرستي",
            "body": "مرحباً {{name}}،\n\nدعتك **{{school_name}}** لإنشاء حساب طالب على مدرستي.\n\nاستخدم **{{email}}** لفتح الواجبات والحصص المباشرة وخطة التعلم.\n\n{{message}}",
            "button": "إنشاء حساب طالب",
            "note": "اطلب مساعدة ولي الأمر إن احتجت. هذا الحساب للطالب وليس لولي الأمر.",
        },
    ),
    _t(
        key="parent_linked",
        category="family",
        name="Child linked to parent account",
        name_ar="ربط الطفل بحساب ولي الأمر",
        audience="Parent",
        trigger="School links a student to an existing parent account",
        mailbox="hello",
        button_var="url",
        sample={**_SAMPLE_PERSON, "school_name": "Al-Noor Quran School", "children": "Maryam Rahman"},
        en={
            "subject": "{{children}} is now linked to your Madrasti account",
            "heading": "Your child is linked",
            "body": "Hello {{name}},\n\n**{{school_name}}** linked **{{children}}** to your parent account.\n\nYou can now follow classes, timetable, attendance, grades, invoices and school messages.",
            "button": "Open My children",
            "note": "",
        },
        ar={
            "subject": "تم ربط {{children}} بحسابك في مدرستي",
            "heading": "تم ربط طفلك بحسابك",
            "body": "مرحباً {{name}}،\n\nقامت **{{school_name}}** بربط **{{children}}** بحساب ولي الأمر الخاص بك.\n\nيمكنك الآن متابعة الصفوف والجدول والحضور والدرجات والفواتير ورسائل المدرسة.",
            "button": "فتح صفحة أطفالي",
            "note": "",
        },
    ),
    _t(
        key="activity_registration_update",
        category="family",
        name="Activity registration update (to parent)",
        name_ar="تحديث التسجيل في النشاط (لولي الأمر)",
        audience="Parent",
        trigger="School confirms / declines / waitlists a registration",
        mailbox="noreply",
        button_var="url",
        sample={"activity": "Summer Quran camp", "student_name": "Maryam", "status": "confirmed", "status_ar": "مؤكَّد", "note": "Please bring a packed lunch."},
        en={
            "subject": "{{activity}}: registration {{status}}",
            "heading": "Registration {{status}}",
            "body": "**{{student_name}}**’s registration for **{{activity}}** was {{status}}.\n\nNote from the school: {{note}}",
            "button": "See activities",
            "note": "",
        },
        ar={
            "subject": "{{activity}}: حالة التسجيل {{status_ar}}",
            "heading": "حالة التسجيل: {{status_ar}}",
            "body": "حالة تسجيل **{{student_name}}** في **{{activity}}** أصبحت: {{status_ar}}.\n\nملاحظة من المدرسة: {{note}}",
            "button": "عرض الأنشطة",
            "note": "",
        },
    ),
    _t(
        key="school_message",
        category="family",
        name="Message from school / tutor",
        name_ar="رسالة من المدرسة أو المعلّم",
        audience="Parent / student",
        trigger="School or tutor sends a message with email turned on",
        mailbox="noreply",
        button_var="url",
        sample={
            "sender_name": "Ms Fatima",
            "school_name": "Al-Noor Quran School",
            "subject": "Trip on Saturday",
            "message": "Assalamu alaikum,\n\nWe are visiting the museum on Saturday. Please send a packed lunch.",
            "needs_confirmation": "yes",
        },
        en={
            "subject": "{{school_name}}: {{subject}}",
            "heading": "{{subject}}",
            "body": "You have a new message from **{{sender_name}}** ({{school_name}}).\n\n{{message}}\n\n[if needs_confirmation] **Please confirm:** open Madrasti and press “Confirm” so the school knows you have read this.",
            "button": "Reply in Madrasti",
            "note": "",
        },
        ar={
            "subject": "{{school_name}}: {{subject}}",
            "heading": "{{subject}}",
            "body": "لديك رسالة جديدة من **{{sender_name}}** ({{school_name}}).\n\n{{message}}\n\n[if needs_confirmation] **يرجى التأكيد:** افتح مدرستي واضغط «تأكيد» لتعرف المدرسة أنك قرأت الرسالة.",
            "button": "الرد في مدرستي",
            "note": "",
        },
    ),
    _t(
        key="message_confirmed",
        category="family",
        name="Message read confirmation (to sender)",
        name_ar="تأكيد قراءة الرسالة (للمرسل)",
        audience="School staff / tutor",
        trigger="A parent confirms a message that asked for confirmation",
        mailbox="noreply",
        sample={"who": "Aisha Rahman", "subject": "Trip on Saturday", "note": "Thank you, lunch will be ready."},
        en={
            "subject": "Confirmed: {{subject}}",
            "heading": "Message confirmed",
            "body": "**{{who}}** confirmed your message “{{subject}}”.\n\nTheir note: {{note}}",
            "button": "",
            "note": "",
        },
        ar={
            "subject": "تم التأكيد: {{subject}}",
            "heading": "تم تأكيد الرسالة",
            "body": "قام **{{who}}** بتأكيد قراءة رسالتك «{{subject}}».\n\nملاحظته: {{note}}",
            "button": "",
            "note": "",
        },
    ),
    # ------------------------------------------------------------------ payments
    _t(
        key="fee_invoice",
        category="payments",
        name="New fee invoice",
        name_ar="فاتورة رسوم جديدة",
        audience="Parent / payer",
        trigger="School issues an invoice",
        mailbox="payment",
        button_var="pay_url",
        facts=(
            ("invoice_no", "Invoice", "رقم الفاتورة"),
            ("student_name", "Student", "الطالب"),
            ("class_name", "Class", "الصف"),
            ("semester", "Term", "الفصل الدراسي"),
            ("description", "For", "البيان"),
            ("amount", "Amount", "المبلغ"),
            ("due_on", "Due", "تاريخ الاستحقاق"),
        ),
        sample={
            "name": "Rahman family",
            "school_name": "Al-Noor Quran School",
            "invoice_no": "INV-12-1004",
            "student_name": "Maryam Rahman",
            "class_name": "Hifz Level 2",
            "semester": "Autumn term",
            "description": "Autumn term fees",
            "amount": "£120.00",
            "due_on": "15 Jan 2027",
        },
        en={
            "subject": "{{school_name}}: invoice {{invoice_no}} — {{amount}}",
            "heading": "New invoice from {{school_name}}",
            "body": "Hello {{name}},\n\n**{{school_name}}** has issued a new invoice. You can view and pay it online in Madrasti.\n\n{{message}}",
            "button": "View & pay",
            "note": "",
        },
        ar={
            "subject": "{{school_name}}: فاتورة {{invoice_no}} — {{amount}}",
            "heading": "فاتورة جديدة من {{school_name}}",
            "body": "مرحباً {{name}}،\n\nأصدرت **{{school_name}}** فاتورة جديدة. يمكنك الاطلاع عليها ودفعها إلكترونياً في مدرستي.\n\n{{message}}",
            "button": "عرض الفاتورة والدفع",
            "note": "",
        },
    ),
    _t(
        key="fee_reminder",
        category="payments",
        name="Payment reminder",
        name_ar="تذكير بالدفع",
        audience="Parent / payer",
        trigger="School sends a reminder for an unpaid invoice (not yet overdue)",
        mailbox="payment",
        button_var="pay_url",
        facts=(
            ("invoice_no", "Invoice", "رقم الفاتورة"),
            ("student_name", "Student", "الطالب"),
            ("description", "For", "البيان"),
            ("amount", "Amount", "المبلغ"),
            ("due_on", "Due", "تاريخ الاستحقاق"),
        ),
        sample={"name": "Rahman family", "school_name": "Al-Noor Quran School", "invoice_no": "INV-12-1004", "student_name": "Maryam Rahman", "description": "Autumn term fees", "amount": "£120.00", "due_on": "15 Jan 2027"},
        en={
            "subject": "Reminder: {{school_name}} invoice {{invoice_no}} — {{amount}}",
            "heading": "A friendly payment reminder",
            "body": "Hello {{name}},\n\nThis is a friendly reminder that invoice **{{invoice_no}}** from **{{school_name}}** is due on **{{due_on}}**.",
            "button": "Pay now",
            "note": "Already paid? Thank you — please ignore this reminder.",
        },
        ar={
            "subject": "تذكير: فاتورة {{school_name}} رقم {{invoice_no}} — {{amount}}",
            "heading": "تذكير لطيف بالدفع",
            "body": "مرحباً {{name}}،\n\nنذكّرك بأن الفاتورة **{{invoice_no}}** من **{{school_name}}** مستحقة بتاريخ **{{due_on}}**.",
            "button": "ادفع الآن",
            "note": "هل دفعت بالفعل؟ شكراً لك — تجاهل هذا التذكير.",
        },
    ),
    _t(
        key="fee_overdue",
        category="payments",
        name="Overdue invoice",
        name_ar="فاتورة متأخرة",
        audience="Parent / payer",
        trigger="School sends a reminder for an overdue invoice",
        mailbox="payment",
        button_var="pay_url",
        facts=(
            ("invoice_no", "Invoice", "رقم الفاتورة"),
            ("student_name", "Student", "الطالب"),
            ("description", "For", "البيان"),
            ("amount", "Amount", "المبلغ"),
            ("due_on", "Was due", "كان مستحقاً في"),
        ),
        sample={"name": "Rahman family", "school_name": "Al-Noor Quran School", "invoice_no": "INV-12-1004", "student_name": "Maryam Rahman", "description": "Autumn term fees", "amount": "£120.00", "due_on": "15 Jan 2027"},
        en={
            "subject": "Overdue: {{school_name}} invoice {{invoice_no}} — {{amount}}",
            "heading": "Your invoice is overdue",
            "body": "Hello {{name}},\n\nInvoice **{{invoice_no}}** from **{{school_name}}** was due on **{{due_on}}** and is still unpaid. Please pay as soon as you can, or contact the school if you need help.",
            "button": "Pay now",
            "note": "Already paid? Thank you — please ignore this message.",
        },
        ar={
            "subject": "متأخرة: فاتورة {{school_name}} رقم {{invoice_no}} — {{amount}}",
            "heading": "فاتورتك متأخرة",
            "body": "مرحباً {{name}}،\n\nالفاتورة **{{invoice_no}}** من **{{school_name}}** كانت مستحقة بتاريخ **{{due_on}}** ولم تُدفع بعد. يرجى الدفع في أقرب وقت، أو التواصل مع المدرسة إذا احتجت إلى مساعدة.",
            "button": "ادفع الآن",
            "note": "هل دفعت بالفعل؟ شكراً لك — تجاهل هذه الرسالة.",
        },
    ),
    _t(
        key="fee_receipt",
        category="payments",
        name="Payment receipt",
        name_ar="إيصال الدفع",
        audience="Parent / payer",
        trigger="An invoice is paid online or marked paid by the school",
        mailbox="payment",
        button_var="url",
        facts=(
            ("receipt_no", "Receipt", "رقم الإيصال"),
            ("invoice_no", "Invoice", "رقم الفاتورة"),
            ("student_name", "Student", "الطالب"),
            ("description", "For", "البيان"),
            ("amount", "Amount paid", "المبلغ المدفوع"),
            ("method", "Method", "طريقة الدفع"),
            ("paid_on", "Date", "التاريخ"),
        ),
        sample={"name": "Rahman family", "school_name": "Al-Noor Quran School", "receipt_no": "RCP-12-55-31877", "invoice_no": "INV-12-1004", "student_name": "Maryam Rahman", "description": "Autumn term fees", "amount": "£120.00", "method": "Card", "paid_on": "10 Jan 2027"},
        en={
            "subject": "Receipt {{receipt_no}} — {{school_name}}",
            "heading": "Payment received — thank you",
            "body": "Hello {{name}},\n\nThank you — **{{school_name}}** received your payment. Keep this email as your receipt.",
            "button": "View payments",
            "note": "",
        },
        ar={
            "subject": "إيصال {{receipt_no}} — {{school_name}}",
            "heading": "تم استلام الدفعة — شكراً لك",
            "body": "مرحباً {{name}}،\n\nشكراً لك — استلمت **{{school_name}}** دفعتك. احتفظ بهذه الرسالة كإيصال.",
            "button": "عرض المدفوعات",
            "note": "",
        },
    ),
    _t(
        key="school_bank_transfer",
        category="payments",
        name="School bank transfer",
        name_ar="تحويل بنكي للمدرسة",
        audience="School admin",
        trigger="A school subscribes and needs to pay by bank transfer",
        mailbox="payment",
        button_var="url",
        code_var="reference",
        code_label=("Payment reference", "مرجع الدفع"),
        facts=(
            ("school_name", "School", "المدرسة"),
            ("amount", "Amount", "المبلغ"),
            ("reference", "Reference", "المرجع"),
            ("account_name", "Account name", "اسم الحساب"),
            ("bank_name", "Bank", "البنك"),
            ("sort_code", "Sort code", "رمز الفرز"),
            ("account_number", "Account number", "رقم الحساب"),
            ("iban", "IBAN", "الآيبان"),
        ),
        sample={
            "name": "Aisha Rahman",
            "school_name": "Al-Noor Quran School",
            "amount": "£99.00",
            "reference": "ALNO0012",
            "account_name": "Madrasti Ltd",
            "bank_name": "Example Bank",
            "sort_code": "12-34-56",
            "account_number": "12345678",
            "iban": "",
            "bank_note": "",
            "url": "https://madrasti.online/dashboard/modules",
        },
        en={
            "subject": "Pay {{amount}} by bank transfer — reference {{reference}}",
            "heading": "Bank transfer details",
            "body": "Hello {{name}},\n\n**{{school_name}}** subscribed for **{{amount}}**. Pay by bank transfer and put **{{reference}}** on the transfer so the payment can be matched.\n\n{{bank_note}}",
            "button": "Open payment page",
            "note": "Access opens after the transfer is marked received.",
        },
        ar={
            "subject": "ادفع {{amount}} بتحويل بنكي — المرجع {{reference}}",
            "heading": "تفاصيل التحويل البنكي",
            "body": "مرحباً {{name}}،\n\nاشتركت **{{school_name}}** بمبلغ **{{amount}}**. ادفع بتحويل بنكي وضع **{{reference}}** في التحويل حتى يمكن مطابقة الدفعة.\n\n{{bank_note}}",
            "button": "فتح صفحة الدفع",
            "note": "يُفتح الوصول بعد تأكيد استلام التحويل.",
        },
    ),
    _t(
        key="school_trial_welcome",
        category="school",
        name="School free trial welcome",
        name_ar="ترحيب بالتجربة المجانية للمدرسة",
        audience="School admin",
        trigger="A school starts the free Core trial",
        mailbox="hello",
        button_var="url",
        sample={"school_name": "Al-Noor Quran School", "days": "30", "ends_on": "2027-01-22", "url": "https://madrasti.online/dashboard/modules"},
        en={
            "subject": "Welcome — {{school_name}} free trial is open",
            "heading": "Your free trial has started",
            "body": "Welcome. **{{school_name}}** now has Core for **{{days}} days**, until **{{ends_on}}**.\n\nNo card was needed. Add-ons stay separate. When the trial ends, Core closes until the yearly transfer is marked received.",
            "button": "Open modules",
            "note": "",
        },
        ar={
            "subject": "أهلاً بك — التجربة المجانية لـ {{school_name}} مفتوحة",
            "heading": "بدأت تجربتك المجانية",
            "body": "أهلاً بك. أصبحت الباقة الأساسية لـ **{{school_name}}** مفتوحة لمدة **{{days}} يوماً**، حتى **{{ends_on}}**.\n\nلم نطلب بطاقة. تبقى الإضافات منفصلة. عند انتهاء التجربة تُغلق الأساسية حتى يُؤكَّد التحويل السنوي.",
            "button": "فتح الوحدات",
            "note": "",
        },
    ),
    _t(
        key="school_trial_ending",
        category="payments",
        name="School free trial ending",
        name_ar="اقتراب انتهاء التجربة المجانية",
        audience="School admin",
        trigger="14 / 7 / 1 days before the school free trial ends",
        mailbox="payment",
        button_var="url",
        sample={"school_name": "Al-Noor Quran School", "days": "7", "ends_on": "2027-01-22", "url": "https://madrasti.online/dashboard/modules"},
        en={
            "subject": "{{school_name}} free trial ends in {{days}} days",
            "heading": "Your free trial is ending",
            "body": "The free Core trial for **{{school_name}}** ends on **{{ends_on}}** (in {{days}} days).\n\nAfter that date Core closes until you request Core and the bank transfer is marked received. No card is charged automatically.",
            "button": "Open modules",
            "note": "",
        },
        ar={
            "subject": "تنتهي التجربة المجانية لـ {{school_name}} خلال {{days}} يوماً",
            "heading": "تجربتك المجانية على وشك الانتهاء",
            "body": "تنتهي التجربة المجانية للباقة الأساسية لـ **{{school_name}}** بتاريخ **{{ends_on}}** (بعد {{days}} يوماً).\n\nبعد ذلك التاريخ تُغلق الأساسية حتى تطلب الباقة ويُؤكَّد التحويل البنكي. لا تُخصم أي بطاقة تلقائياً.",
            "button": "فتح الوحدات",
            "note": "",
        },
    ),
    _t(
        key="hr_renewal",
        category="payments",
        name="HR & Finance renewal reminder",
        name_ar="تذكير بتجديد الموارد البشرية والمالية",
        audience="School admin",
        trigger="30 / 15 / 7 days before the HR & Finance package renews",
        mailbox="payment",
        button_var="url",
        sample={"school_name": "Al-Noor Quran School", "days": "15", "renews_on": "2027-02-01"},
        en={
            "subject": "HR & Finance renews in {{days}} days — {{school_name}}",
            "heading": "Your HR & Finance plan renews soon",
            "body": "The HR & Finance subscription for **{{school_name}}** renews on **{{renews_on}}** (in {{days}} days).\n\nAfter expiry the module becomes export-only until it is renewed.",
            "button": "Manage subscription",
            "note": "",
        },
        ar={
            "subject": "يتجدد اشتراك الموارد البشرية والمالية خلال {{days}} يوماً — {{school_name}}",
            "heading": "اشتراك الموارد البشرية والمالية يتجدد قريباً",
            "body": "يتجدد اشتراك الموارد البشرية والمالية لـ **{{school_name}}** بتاريخ **{{renews_on}}** (بعد {{days}} يوماً).\n\nبعد انتهاء الاشتراك يصبح القسم للتصدير فقط حتى يتم التجديد.",
            "button": "إدارة الاشتراك",
            "note": "",
        },
    ),
    # ------------------------------------------------------------------ marketplace
    _t(
        key="order_payment_link",
        category="marketplace",
        name="Shop order — complete payment",
        name_ar="طلب المتجر — إكمال الدفع",
        audience="Buyer",
        trigger="Buyer starts checkout in the shop",
        mailbox="payment",
        button_var="pay_url",
        facts=(
            ("order_no", "Order", "رقم الطلب"),
            ("product", "Item", "المنتج"),
            ("quantity", "Quantity", "الكمية"),
            ("total", "Total", "الإجمالي"),
            ("provider", "Payment method", "طريقة الدفع"),
        ),
        sample={"name": "Aisha Rahman", "order_no": "#1042", "product": "Mushaf — medium size", "quantity": "1", "total": "£18.00", "provider": "Stripe", "pay_url": "https://madrasti.online/marketplace/pay?order=1042"},
        en={
            "subject": "Complete your Madrasti order {{order_no}}",
            "heading": "Complete your order",
            "body": "Hello {{name}},\n\nThank you for your order. Press the button below to complete the payment.",
            "button": "Complete payment",
            "note": "If you already paid, you can ignore this email.",
        },
        ar={
            "subject": "أكمل طلبك {{order_no}} في مدرستي",
            "heading": "أكمل طلبك",
            "body": "مرحباً {{name}}،\n\nشكراً لطلبك. اضغط على الزر أدناه لإكمال الدفع.",
            "button": "إكمال الدفع",
            "note": "إذا كنت قد دفعت بالفعل فتجاهل هذه الرسالة.",
        },
    ),
    _t(
        key="order_paid",
        category="marketplace",
        name="Shop order — payment received",
        name_ar="طلب المتجر — تم استلام الدفع",
        audience="Buyer",
        trigger="Shop order is paid",
        mailbox="payment",
        facts=(
            ("order_no", "Order", "رقم الطلب"),
            ("product", "Item", "المنتج"),
            ("quantity", "Quantity", "الكمية"),
            ("total", "Total paid", "المبلغ المدفوع"),
            ("provider", "Payment method", "طريقة الدفع"),
        ),
        sample={"name": "Aisha Rahman", "order_no": "#1042", "product": "Mushaf — medium size", "quantity": "1", "total": "£18.00", "provider": "Stripe"},
        en={
            "subject": "Payment received — order {{order_no}}",
            "heading": "Thank you for your order",
            "body": "Hello {{name}},\n\nWe received your payment. Your order is confirmed and will be prepared soon.",
            "button": "",
            "note": "Keep this email as your receipt.",
        },
        ar={
            "subject": "تم استلام الدفع — الطلب {{order_no}}",
            "heading": "شكراً لطلبك",
            "body": "مرحباً {{name}}،\n\nاستلمنا دفعتك. تم تأكيد طلبك وسيتم تجهيزه قريباً.",
            "button": "",
            "note": "احتفظ بهذه الرسالة كإيصال.",
        },
    ),
    # ------------------------------------------------------------------ classes
    _t(
        key="booking_request",
        category="classes",
        name="Class request sent to the tutor",
        name_ar="أُرسل طلب الصف إلى المعلم",
        audience="Parent",
        trigger="A parent requests a tutor class for a child",
        mailbox="noreply",
        button_var="url",
        facts=(
            ("class_name", "Class", "الصف"),
            ("student_name", "Student", "الطالب"),
            ("slot", "Time", "الموعد"),
            ("booking_id", "Booking", "رقم الحجز"),
        ),
        sample={"class_name": "Tajweed for beginners", "student_name": "Maryam", "slot": "Saturdays 10:00", "booking_id": "381"},
        en={
            "subject": "Class request received — {{class_name}}",
            "heading": "Your class request is with the tutor",
            "body": "We sent the request for {{student_name}} to the tutor. The tutor may approve it or invite you to an assessment first. If the class has a fee, Madrasti will send a payment link after approval. The student is registered only after Madrasti confirms the payment.",
            "button": "Open Madrasti",
            "note": "",
        },
        ar={
            "subject": "تم استلام طلب الصف — {{class_name}}",
            "heading": "طلب الصف لدى المعلم",
            "body": "أرسلنا طلب {{student_name}} إلى المعلم. قد يوافق المعلم أو يدعوكم لتقييم أولاً. إذا كان للصف رسوم، ترسل مدرستي رابط الدفع بعد الموافقة. يُسجَّل الطالب فقط بعد أن تؤكد مدرستي الدفع.",
            "button": "افتح مدرستي",
            "note": "",
        },
    ),
    _t(
        key="booking_payment_link",
        category="classes",
        name="Class payment link after tutor approval",
        name_ar="رابط دفع الصف بعد موافقة المعلم",
        audience="Parent",
        trigger="Tutor approves a paid class request",
        mailbox="payment",
        button_var="pay_url",
        facts=(
            ("class_name", "Class", "الصف"),
            ("student_name", "Student", "الطالب"),
            ("amount", "Amount", "المبلغ"),
            ("payment_reference", "Payment reference", "مرجع الدفع"),
            ("booking_id", "Booking", "رقم الحجز"),
        ),
        sample={
            "class_name": "Tajweed for beginners",
            "student_name": "Maryam",
            "amount": "£40.00",
            "payment_reference": "MARY0001",
            "booking_id": "381",
            "pay_url": "https://madrasti.online/booking/pay?id=381",
        },
        en={
            "subject": "Pay Madrasti to join {{class_name}}",
            "heading": "Complete the class payment",
            "body": "The tutor approved {{student_name}} for {{class_name}}. Pay {{amount}} to Madrasti by bank transfer and use reference {{payment_reference}}. The student is registered after Madrasti confirms the payment. The tutor is paid later, after the platform commission.",
            "button": "Open payment details",
            "note": "Pay the Madrasti account shown on the payment page. Do not pay the tutor directly.",
        },
        ar={
            "subject": "ادفع لمدرستي للانضمام إلى {{class_name}}",
            "heading": "أكمل دفع الصف",
            "body": "وافق المعلم على {{student_name}} في {{class_name}}. ادفع {{amount}} لمدرستي عبر التحويل البنكي واستخدم المرجع {{payment_reference}}. يُسجَّل الطالب بعد أن تؤكد مدرستي الدفع. يُدفع للمعلم لاحقاً بعد خصم عمولة المنصة.",
            "button": "افتح تفاصيل الدفع",
            "note": "ادفع لحساب مدرستي الظاهر في صفحة الدفع. لا تدفع للمعلم مباشرة.",
        },
    ),
    _t(
        key="class_added",
        category="classes",
        name="Student added to a class",
        name_ar="إضافة طالب إلى صف",
        audience="Parent",
        trigger="Tutor adds a student to a class",
        mailbox="noreply",
        button_var="url",
        sample={"student_name": "Maryam", "class_name": "Tajweed for beginners", "tutor_name": "Ustadh Omar"},
        en={
            "subject": "{{student_name}} was added to {{class_name}}",
            "heading": "Added to class",
            "body": "**{{student_name}}** was added to **{{class_name}}**.\n\nTutor: {{tutor_name}}",
            "button": "See classes",
            "note": "",
        },
        ar={
            "subject": "تمت إضافة {{student_name}} إلى {{class_name}}",
            "heading": "تمت الإضافة إلى الصف",
            "body": "تمت إضافة **{{student_name}}** إلى **{{class_name}}**.\n\nالمعلّم: {{tutor_name}}",
            "button": "عرض الصفوف",
            "note": "",
        },
    ),
    _t(
        key="class_removed",
        category="classes",
        name="Student removed from a class",
        name_ar="إزالة طالب من صف",
        audience="Parent",
        trigger="Tutor removes a student from a class",
        mailbox="noreply",
        sample={"student_name": "Maryam", "class_name": "Tajweed for beginners", "reason": "Moved to the advanced group."},
        en={
            "subject": "Class update — {{class_name}}",
            "heading": "Class update",
            "body": "**{{student_name}}** was removed from **{{class_name}}**.\n\nReason: {{reason}}",
            "button": "",
            "note": "",
        },
        ar={
            "subject": "تحديث الصف — {{class_name}}",
            "heading": "تحديث الصف",
            "body": "تمت إزالة **{{student_name}}** من **{{class_name}}**.\n\nالسبب: {{reason}}",
            "button": "",
            "note": "",
        },
    ),
    _t(
        key="class_announcement",
        category="classes",
        name="Class announcement / cancellation",
        name_ar="إعلان أو إلغاء صف",
        audience="Parents in a class",
        trigger="Tutor sends a class update, emergency or cancellation",
        mailbox="noreply",
        facts=(("class_name", "Class", "الصف"), ("student_name", "Student", "الطالب"), ("tutor_name", "From", "من")),
        sample={"title": "Class cancelled this Saturday", "message": "I am unwell — we will make up the lesson next week.", "class_name": "Tajweed for beginners", "student_name": "Maryam", "tutor_name": "Ustadh Omar"},
        en={
            "subject": "{{title}} — {{class_name}}",
            "heading": "{{title}}",
            "body": "{{message}}",
            "button": "",
            "note": "",
        },
        ar={
            "subject": "{{title}} — {{class_name}}",
            "heading": "{{title}}",
            "body": "{{message}}",
            "button": "",
            "note": "",
        },
    ),
    _t(
        key="meeting_invite",
        category="classes",
        name="Parent meeting invite",
        name_ar="دعوة لقاء ولي الأمر",
        audience="Parent",
        trigger="Teacher schedules a parents’ evening or assessment meeting",
        mailbox="noreply",
        button_var="url",
        facts=(
            ("child_name", "Child", "الطفل"),
            ("when", "When", "الموعد"),
            ("timezone", "Time zone", "المنطقة الزمنية"),
            ("format", "Format", "الطريقة"),
        ),
        sample={"teacher_name": "Ms Fatima", "meeting_type": "parents’ evening", "meeting_type_ar": "لقاء أولياء الأمور", "child_name": "Maryam", "when": "20 Jan 2027 17:30", "timezone": "Europe/London", "format": "online"},
        en={
            "subject": "Please confirm: {{meeting_type}} with {{teacher_name}}",
            "heading": "You are invited to a {{meeting_type}}",
            "body": "**{{teacher_name}}** invited you to a {{meeting_type}}. Please open Madrasti to confirm or decline.\n\n[if has_join_link] The online join link will be sent once you confirm.",
            "button": "Confirm or decline",
            "note": "",
        },
        ar={
            "subject": "يرجى التأكيد: {{meeting_type_ar}} مع {{teacher_name}}",
            "heading": "دعوة إلى {{meeting_type_ar}}",
            "body": "دعاك **{{teacher_name}}** إلى {{meeting_type_ar}}. يرجى فتح مدرستي للتأكيد أو الرفض.\n\n[if has_join_link] سيصلك رابط الدخول بعد التأكيد.",
            "button": "تأكيد أو رفض",
            "note": "",
        },
    ),
    _t(
        key="meeting_confirmed",
        category="classes",
        name="Meeting confirmed — join link",
        name_ar="تأكيد اللقاء — رابط الدخول",
        audience="Parent",
        trigger="Parent confirms an online meeting",
        mailbox="noreply",
        button_var="join_url",
        facts=(("child_name", "Child", "الطفل"), ("when", "When", "الموعد"), ("timezone", "Time zone", "المنطقة الزمنية")),
        sample={"child_name": "Maryam", "when": "20 Jan 2027 17:30", "timezone": "Europe/London", "join_url": "https://class.madrasti.online/room/meet-12"},
        en={
            "subject": "Meeting confirmed — your join link",
            "heading": "Your meeting is confirmed",
            "body": "Thank you for confirming. Use the button below to join at the meeting time.",
            "button": "Join the meeting",
            "note": "",
        },
        ar={
            "subject": "تم تأكيد اللقاء — رابط الدخول",
            "heading": "تم تأكيد اللقاء",
            "body": "شكراً لتأكيدك. استخدم الزر أدناه للدخول في موعد اللقاء.",
            "button": "الدخول إلى اللقاء",
            "note": "",
        },
    ),
    _t(
        key="assessment_scheduled",
        category="classes",
        name="Assessment scheduled",
        name_ar="تم تحديد موعد التقييم",
        audience="Parent",
        trigger="Tutor schedules an assessment for a class request",
        mailbox="noreply",
        button_var="join_url",
        facts=(
            ("child_name", "Child", "الطفل"),
            ("teacher_name", "Tutor", "المعلم"),
            ("when", "When", "الموعد"),
            ("timezone", "Time zone", "المنطقة الزمنية"),
        ),
        sample={
            "teacher_name": "Ustadh Karim",
            "child_name": "Maryam",
            "when": "27 Dec 2026 16:00",
            "timezone": "Europe/London",
            "join_url": "https://madrasti.online/dashboard/live",
        },
        en={
            "subject": "Assessment scheduled with {{teacher_name}}",
            "heading": "Your assessment is scheduled",
            "body": "**{{teacher_name}}** scheduled an assessment for **{{child_name}}**.\n\nStudent: {{child_name}}\nTutor: {{teacher_name}}\nWhen: {{when}} {{timezone}}\n\nOpen the assessment page to see the date, time, and reason. After it is approved, use Join video call.\n\n[if join_url] The button opens that assessment page.",
            "button": "Open assessment",
            "note": "",
        },
        ar={
            "subject": "تم تحديد موعد التقييم مع {{teacher_name}}",
            "heading": "تم تحديد موعد التقييم",
            "body": "حدّد **{{teacher_name}}** موعد تقييم لـ **{{child_name}}**.\n\nالطالب: {{child_name}}\nالمعلم: {{teacher_name}}\nالموعد: {{when}} {{timezone}}\n\nافتح صفحة التقييم لرؤية التاريخ والوقت والسبب. بعد الموافقة استخدم زر الانضمام لمكالمة الفيديو.\n\n[if join_url] الزر يفتح صفحة التقييم.",
            "button": "فتح التقييم",
            "note": "",
        },
    ),
    _t(
        key="assessment_invite",
        category="classes",
        name="Arabic level assessment invite",
        name_ar="دعوة لاختبار تحديد المستوى",
        audience="Student / parent",
        trigger="Tutor creates an assessment link with an email",
        mailbox="noreply",
        button_var="url",
        code_var="code",
        code_label=("Reference", "الرقم المرجعي"),
        sample={"name": "Yusuf", "tutor_name": "Ustadh Omar", "url": "https://madrasti.online/assessment?link=K7Q2", "code": "K7Q2"},
        en={
            "subject": "Arabic level assessment from {{tutor_name}}",
            "heading": "Take your free Arabic level assessment",
            "body": "Hello {{name}},\n\n**{{tutor_name}}** invited you to take a free Arabic level assessment on Madrasti. Open the link and sign in (or create an account) to start.",
            "button": "Start the assessment",
            "note": "",
        },
        ar={
            "subject": "اختبار تحديد مستوى اللغة العربية من {{tutor_name}}",
            "heading": "اختبار مجاني لتحديد مستواك في العربية",
            "body": "مرحباً {{name}}،\n\nدعاك **{{tutor_name}}** لإجراء اختبار مجاني لتحديد مستواك في اللغة العربية على مدرستي. افتح الرابط وسجّل الدخول (أو أنشئ حساباً) للبدء.",
            "button": "ابدأ الاختبار",
            "note": "",
        },
    ),
    _t(
        key="assessment_result_ready",
        category="classes",
        name="Assessment result ready (to tutor)",
        name_ar="نتيجة الاختبار جاهزة (للمعلّم)",
        audience="Tutor",
        trigger="A student finishes an assessment from the tutor’s link",
        mailbox="noreply",
        button_var="url",
        facts=(("student_name", "Student", "الطالب"), ("code", "Link", "الرابط"), ("ref", "Result", "النتيجة")),
        sample={"student_name": "Yusuf", "code": "K7Q2", "ref": "AR-58213"},
        en={
            "subject": "Arabic level result ready — {{student_name}}",
            "heading": "Assessment result ready",
            "body": "**{{student_name}}** finished the Arabic level assessment. Open Arabic level to read the full answers report.",
            "button": "Open the report",
            "note": "",
        },
        ar={
            "subject": "نتيجة تحديد المستوى جاهزة — {{student_name}}",
            "heading": "نتيجة الاختبار جاهزة",
            "body": "أنهى **{{student_name}}** اختبار تحديد المستوى في العربية. افتح صفحة مستوى العربية لقراءة تقرير الإجابات كاملاً.",
            "button": "فتح التقرير",
            "note": "",
        },
    ),
    # ------------------------------------------------------------------ platform
    _t(
        key="admin_message",
        category="platform",
        name="Message from Madrasti admin",
        name_ar="رسالة من إدارة مدرستي",
        audience="Tutor / any user",
        trigger="Platform admin sends a message (e.g. from cash-outs)",
        mailbox="support",
        button_var="url",
        sample={"name": "Ustadh Omar", "title": "Your payout is on its way", "message": "We sent £240 to your bank account today."},
        en={
            "subject": "Madrasti: {{title}}",
            "heading": "{{title}}",
            "body": "Hello {{name}},\n\n{{message}}",
            "button": "Open Madrasti",
            "note": "",
        },
        ar={
            "subject": "مدرستي: {{title}}",
            "heading": "{{title}}",
            "body": "مرحباً {{name}}،\n\n{{message}}",
            "button": "فتح مدرستي",
            "note": "",
        },
    ),
    _t(
        key="safeguarding_officer_alert",
        category="platform",
        name="Safeguarding case alert",
        name_ar="تنبيه حالة حماية",
        audience="Safeguarding officer",
        trigger="New, critical, assigned, escalated or overdue safeguarding case",
        mailbox="support",
        button_var="url",
        sample={"name": "DSL", "ref_code": "SG-0001234", "event": "new"},
        en={
            "subject": "Safeguarding case {{ref_code}} needs attention",
            "heading": "Safeguarding case {{ref_code}}",
            "body": "Hello {{name}},\n\nA safeguarding case ({{ref_code}}) needs authorised review ({{event}}).\n\nThis email does not include names or allegation details. Sign in to Madrasti to open the case if you are an authorised officer.",
            "button": "Open Madrasti",
            "note": "Madrasti is not an emergency service. If someone is in immediate danger, contact local emergency services.",
        },
        ar={
            "subject": "حالة حماية {{ref_code}} تحتاج إلى متابعة",
            "heading": "حالة حماية {{ref_code}}",
            "body": "مرحباً {{name}}،\n\nهناك حالة حماية ({{ref_code}}) تحتاج إلى مراجعة من الموظف المخوّل ({{event}}).\n\nلا يتضمن هذا البريد أسماء أو تفاصيل البلاغ. سجّل الدخول إلى مدرستي إذا كنت موظفاً مخوّلاً.",
            "button": "فتح مدرستي",
            "note": "مدرستي ليست خدمة طوارئ. إذا كان أحدهم في خطر فوري فاتصل بخدمات الطوارئ المحلية.",
        },
    ),
]

_THEME_DIR = Path(__file__).resolve().parents[1] / "data" / "email_themes"


def _attach_theme_html() -> None:
    """Use the live branded HTML for templates that ship a theme file."""
    for tpl in TEMPLATES:
        for lang, bucket in (("en", tpl.en), ("ar", tpl.ar)):
            path = _THEME_DIR / f"{tpl.key}.{lang}.html"
            if path.is_file() and not (bucket.get("html") or "").strip():
                bucket["html"] = path.read_text(encoding="utf-8")


_attach_theme_html()

BY_KEY: dict[str, Tpl] = {t.key: t for t in TEMPLATES}

# --------------------------------------------------------------------------------------
# Overrides cache
# --------------------------------------------------------------------------------------
_overrides: dict[str, dict[str, Any]] = {}


def _row_to_override(row: Any) -> dict[str, Any]:
    try:
        content = json.loads(row.content_json or "{}")
    except ValueError:
        content = {}
    if not isinstance(content, dict):
        content = {}
    return {
        "enabled": bool(row.enabled),
        "lang": row.lang if row.lang in LANGS else None,
        "mailbox": (row.mailbox or "").strip().lower() or None,
        "content": {
            lang: {k: str(v) for k, v in (content.get(lang) or {}).items() if k in FIELDS and v is not None}
            for lang in ("en", "ar")
        },
        "updated_at": row.updated_at.isoformat() if getattr(row, "updated_at", None) else None,
        "updated_by": row.updated_by,
    }


async def load_overrides(db: AsyncSession) -> None:
    from app.models.email_override import EmailTemplateOverride

    rows = (await db.execute(select(EmailTemplateOverride))).scalars().all()
    _overrides.clear()
    for r in rows:
        if r.key in BY_KEY:
            _overrides[r.key] = _row_to_override(r)


def get_override(key: str) -> dict[str, Any] | None:
    return _overrides.get(key)


async def save_override(
    db: AsyncSession,
    key: str,
    *,
    enabled: bool,
    lang: str | None,
    mailbox: str | None,
    content: dict[str, dict[str, str]],
    updated_by: str | None,
) -> dict[str, Any]:
    from app.models.email_override import EmailTemplateOverride

    tpl = BY_KEY[key]
    cleaned: dict[str, dict[str, str]] = {}
    for lg in ("en", "ar"):
        defaults = tpl.en if lg == "en" else tpl.ar
        part = {}
        for f in FIELDS:
            val = (content.get(lg) or {}).get(f)
            if val is None:
                continue
            val = str(val).replace("\r\n", "\n")
            if val.strip() != (defaults.get(f) or "").strip():
                part[f] = val
        if part:
            cleaned[lg] = part
    row = (await db.execute(select(EmailTemplateOverride).where(EmailTemplateOverride.key == key))).scalar_one_or_none()
    if row is None:
        row = EmailTemplateOverride(key=key)
        db.add(row)
    row.enabled = bool(enabled)
    row.lang = lang if lang in LANGS else None
    row.mailbox = (mailbox or "").strip().lower() or None
    row.content_json = json.dumps(cleaned, ensure_ascii=False) if cleaned else None
    row.updated_by = updated_by
    row.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    _overrides[key] = _row_to_override(row)
    return _overrides[key]


async def delete_override(db: AsyncSession, key: str) -> None:
    from app.models.email_override import EmailTemplateOverride

    row = (await db.execute(select(EmailTemplateOverride).where(EmailTemplateOverride.key == key))).scalar_one_or_none()
    if row is not None:
        await db.delete(row)
        await db.commit()
    _overrides.pop(key, None)


# --------------------------------------------------------------------------------------
# Rendering
# --------------------------------------------------------------------------------------
def default_lang() -> str:
    return "both"


def _global_vars() -> dict[str, str]:
    hub = settings.hub_public_url.rstrip("/")
    return {
        "hub_url": hub,
        "login_url": f"{hub}/auth",
        "support_email": "support@madrasti.online",
        "year": str(datetime.now(timezone.utc).year),
    }


def _derive(values: dict[str, str]) -> dict[str, str]:
    role = values.get("role")
    if role:
        raw = role.strip().lower().replace(" ", "_")
        values.setdefault("role_ar", ROLE_AR.get(raw, role))
        values["role"] = role.replace("_", " ")
    if not str(values.get("qr_url") or "").strip():
        target = str(values.get("invite_url") or values.get("join_url") or "").strip()
        if target:
            from urllib.parse import quote

            values["qr_url"] = (
                "https://api.qrserver.com/v1/create-qr-code/?size=280x280&data="
                + quote(target, safe="")
            )
    return values


def variables_for(tpl: Tpl) -> list[str]:
    names: set[str] = set()
    for part in (tpl.en, tpl.ar):
        for v in part.values():
            names.update(_VAR.findall(v or ""))
            names.update(_IF.findall(v or ""))
    for var, _a, _b in tpl.facts:
        names.add(var)
    for extra in (tpl.button_var, tpl.code_var, tpl.image_var):
        if extra:
            names.add(extra)
    names.update(tpl.sample.keys())
    return sorted(n for n in names if n not in _global_vars())


def _fill_plain(text: str, values: dict[str, str]) -> str:
    return _VAR.sub(lambda m: values.get(m.group(1), ""), text or "")


def _fill_html(text: str, values: dict[str, str]) -> str:
    return inline_markup(_VAR.sub(lambda m: esc(values.get(m.group(1), "")), esc(text or "")))


def _paragraphs(body: str, values: dict[str, str]) -> list[str]:
    out: list[str] = []
    for para in re.split(r"\n\s*\n", (body or "").strip()):
        para = para.strip()
        if not para:
            continue
        m = _IF.match(para)
        if m:
            if not str(values.get(m.group(1)) or "").strip():
                continue
            para = para[m.end():]
        names = _VAR.findall(para)
        if names and all(not str(values.get(n) or "").strip() for n in names):
            continue
        if names and len(names) == 1 and para.strip() == "{{" + names[0] + "}}":
            # A whole-paragraph variable (e.g. a free-text message) keeps its own paragraphs.
            for sub in re.split(r"\n\s*\n", str(values.get(names[0]) or "").strip()):
                if sub.strip():
                    out.append(AUTO_DIR + inline_markup(esc(sub.strip())))
            continue
        out.append(_fill_html(para, values))
    return out


def _content(tpl: Tpl, lang: str, override: dict[str, Any] | None, content: dict[str, dict[str, str]] | None) -> dict[str, str]:
    base = dict(tpl.en if lang == "en" else tpl.ar)
    if override:
        base.update((override.get("content") or {}).get(lang) or {})
    if content:
        base.update({k: v for k, v in (content.get(lang) or {}).items() if k in FIELDS and v is not None})
    return base


def _fill_html_template(html: str, values: dict[str, str]) -> str:
    """Replace {{variables}} inside pasted HTML; escape values only (leave markup intact)."""
    return _VAR.sub(lambda m: esc(values.get(m.group(1), "")), html or "")


def _is_full_html_document(html: str) -> bool:
    s = (html or "").strip()
    if not s:
        return False
    if LAYOUT_MARKER in s:
        return True
    return bool(_FULL_DOC_RE.search(s))


def _finalize_custom_html(subject: str, filled: str) -> str:
    if _is_full_html_document(filled):
        return filled
    return wrap_html_fragment(subject or "Madrasti", filled)


def placeholder_values(tpl: Tpl) -> dict[str, str]:
    """Map every known template variable to its ``{{name}}`` shortcode (for HTML export)."""
    names: set[str] = set(variables_for(tpl))
    names.update(_global_vars().keys())
    names.update(tpl.sample.keys())
    for extra in (tpl.button_var, tpl.code_var, tpl.image_var):
        if extra:
            names.add(extra)
    for var, _a, _b in tpl.facts:
        names.add(var)
    return {n: "{{" + n + "}}" for n in names if n}


def render(
    key: str,
    values: dict[str, Any] | None = None,
    *,
    lang: str | None = None,
    content: dict[str, dict[str, str]] | None = None,
    use_sample: bool = False,
    keep_placeholders: bool = False,
) -> dict[str, Any]:
    """Render a template. `content` = unsaved edits (admin preview).

    If a language has a non-empty ``html`` override, that pasted HTML is used for the
    message (full document as-is, or fragment wrapped in the branded layout).

    ``keep_placeholders=True`` fills variables with ``{{name}}`` so admins can copy
    the current branded HTML and still keep shortcodes.
    """
    tpl = BY_KEY[key]
    override = get_override(key)
    if keep_placeholders:
        vals = placeholder_values(tpl)
        for k, v in (values or {}).items():
            if v is not None and str(v).strip():
                vals[k] = str(v)
    else:
        vals = {**_global_vars()}
        if use_sample:
            vals.update({k: str(v) for k, v in tpl.sample.items()})
            if tpl.button_var and not tpl.sample.get(tpl.button_var):
                vals[tpl.button_var] = f"{vals['hub_url']}/dashboard"
        for k, v in (values or {}).items():
            vals[k] = "" if v is None else str(v)
        vals = _derive(vals)

    chosen = lang or (override or {}).get("lang") or default_lang()
    langs = ["en", "ar"] if chosen == "both" else [chosen if chosen in ("en", "ar") else "en"]
    sections: list[Section] = []
    subjects: list[str] = []
    custom_html: list[str] = []
    for lg in langs:
        c = _content(tpl, lg, override, content)
        subjects.append(" ".join(_fill_plain(c.get("subject", ""), vals).split()))
        raw_html = (c.get("html") or "").strip()
        if raw_html:
            filled = _fill_html_template(raw_html, vals)
            custom_html.append(_finalize_custom_html(subjects[-1], filled))
            continue
        facts = [
            (esc(label_en if lg == "en" else label_ar), inline_markup(esc(vals.get(var, ""))))
            for var, label_en, label_ar in tpl.facts
            if str(vals.get(var) or "").strip()
        ]
        button_url = vals.get(tpl.button_var, "") if tpl.button_var else ""
        sections.append(
            Section(
                dir="rtl" if lg == "ar" else "ltr",
                heading=_fill_html(c.get("heading", ""), vals),
                paragraphs=_paragraphs(c.get("body", ""), vals),
                facts=facts,
                code=esc(vals.get(tpl.code_var, "")) if tpl.code_var else "",
                code_label=esc(tpl.code_label[0] if lg == "en" else tpl.code_label[1]),
                image_url=esc(vals.get(tpl.image_var, "")) if tpl.image_var else "",
                image_alt="QR code",
                button_label=_fill_html(c.get("button", ""), vals) if button_url else "",
                button_url=esc(button_url),
                link_hint=_LINK_HINT[lg],
                note=_fill_html(c.get("note", ""), vals),
            )
        )
    subject = subjects[0] if subjects else "Madrasti"
    if (
        len(subjects) == 2
        and subjects[1]
        and subjects[1] != subjects[0]
        and len(subjects[0]) + len(subjects[1]) <= 110
    ):
        subject = f"{subjects[0]} | {subjects[1]}"

    if custom_html and not sections:
        html = custom_html[0] if len(custom_html) == 1 else "\n".join(custom_html)
        text = html_to_text(html)
    elif sections and not custom_html:
        preheader = " ".join(re.sub(r"<[^>]+>", " ", " ".join(sections[0].paragraphs)).split())[:150]
        html = render_email(sections=sections, title=subjects[0], preheader=preheader)
        text = render_text(sections)
    else:
        # Mixed: branded field sections + pasted HTML documents
        preheader = ""
        if sections:
            preheader = " ".join(re.sub(r"<[^>]+>", " ", " ".join(sections[0].paragraphs)).split())[:150]
            html = render_email(sections=sections, title=subjects[0], preheader=preheader)
            text = render_text(sections)
        else:
            html = ""
            text = ""
        for chunk in custom_html:
            html = f"{html}\n{chunk}" if html else chunk
            text = f"{text}\n{html_to_text(chunk)}".strip()

    from app.services.email_gmail import prepare_email_html

    return {
        "key": key,
        "subject": subject,
        "html": prepare_email_html(html),
        "text": text,
        "mailbox": (override or {}).get("mailbox") or tpl.mailbox,
        "enabled": (override or {}).get("enabled", True),
        "lang": chosen,
    }


def send_template(
    key: str,
    to: str | None,
    *,
    lang: str | None = None,
    mailbox: str | None = None,
    wait: bool | None = None,
    reply_to: str | None = None,
    **values: Any,
) -> dict[str, Any]:
    """Render a catalogue template and send it. Never raises."""
    from app.services.email import send_email

    if not to or "@" not in str(to):
        return {"ok": False, "channel": "skipped", "detail": "No recipient"}
    from app.services.family import is_child_login_email

    if is_child_login_email(str(to)):
        return {"ok": False, "channel": "skipped", "detail": "Child login has no mailbox"}
    try:
        msg = render(key, values, lang=lang)
    except Exception as exc:  # noqa: BLE001
        import logging

        logging.getLogger("madrasti.email").exception("Template %s failed to render", key)
        return {"ok": False, "channel": "render_error", "detail": str(exc)}
    if not msg["enabled"]:
        return {"ok": False, "channel": "disabled", "detail": f"Template {key} is switched off"}
    try:
        return send_email(
            to=str(to),
            subject=msg["subject"],
            html=msg["html"],
            text=msg["text"],
            mailbox=mailbox or msg["mailbox"],
            template_key=key,
            reply_to=reply_to,
            wait=wait,
        )
    except Exception as exc:  # noqa: BLE001
        import logging

        logging.getLogger("madrasti.email").exception("Template %s failed to send", key)
        return {"ok": False, "channel": "error", "detail": str(exc)}


def catalog_summary() -> list[dict[str, Any]]:
    out = []
    for t in TEMPLATES:
        ov = get_override(t.key) or {}
        out.append(
            {
                "key": t.key,
                "category": t.category,
                "name": t.name,
                "name_ar": t.name_ar,
                "audience": t.audience,
                "trigger": t.trigger,
                "mailbox": ov.get("mailbox") or t.mailbox,
                "default_mailbox": t.mailbox,
                "enabled": ov.get("enabled", True),
                "lang": ov.get("lang") or default_lang(),
                "edited": bool(ov and any((ov.get("content") or {}).get(lg) for lg in ("en", "ar"))),
                "updated_at": ov.get("updated_at"),
                "subject_en": (ov.get("content", {}).get("en", {}).get("subject") if ov else None) or t.en["subject"],
            }
        )
    return out


def catalog_detail(key: str) -> dict[str, Any]:
    t = BY_KEY[key]
    ov = get_override(key) or {}
    current = {lg: _content(t, lg, ov or None, None) for lg in ("en", "ar")}
    return {
        **next(x for x in catalog_summary() if x["key"] == key),
        "defaults": {"en": dict(t.en), "ar": dict(t.ar)},
        "content": current,
        "variables": variables_for(t),
        "sample": dict(t.sample),
        "has_button": bool(t.button_var),
        "facts": [{"var": v, "en": a, "ar": b} for v, a, b in t.facts],
    }
