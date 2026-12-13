"""Seed verified public knowledge articles (no invented prices or features)."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.db.session import AsyncSessionLocal
from app.models.engagement import EngagementKbArticle
from app.modules.engagement import kb as kb_svc

HUB = "https://madrasti.online"

# Only facts confirmed by public routes, legal docs, or existing engagement tools.
ARTICLES = [
    {
        "slug": "what-is-madrasti",
        "title": "What is Madrasti?",
        "language": "en",
        "category": "product",
        "target_audience": "visitor",
        "keywords": "madrasti, platform, overview, education",
        "related_services": "schools,tutors,self-study,quran,arabic",
        "questions": ["What is Madrasti?", "Tell me about Madrasti", "What does Madrasti offer?"],
        "urls": [HUB],
        "source_reference": "public site + engagement seed",
        "priority": 90,
        "body": (
            "Madrasti is an educational platform that connects schools, teachers, private tutors, "
            "parents, students and independent learners. Official website: "
            f"{HUB}. Use the website directories and registration pages for the next step that matches your needs."
        ),
    },
    {
        "slug": "madrasti-overview-ar",
        "title": "ما هي مدرستي؟",
        "language": "ar",
        "category": "product",
        "target_audience": "visitor",
        "keywords": "مدرستي, منصة, تعليم",
        "related_services": "schools,tutors,self-study",
        "questions": ["ما هي مدرستي؟", "عرفني على مدرستي", "ماذا تقدم منصة مدرستي؟"],
        "urls": [HUB],
        "source_reference": "public site + engagement seed",
        "priority": 90,
        "body": (
            "مدرستي منصة تعليمية تربط المدارس والمعلمين والمعلمين الخصوصيين وأولياء الأمور والطلاب "
            f"والمتعلمين المستقلين. الموقع الرسمي: {HUB}. استخدم صفحات التسجيل والدليل لاختيار الخدمة المناسبة."
        ),
    },
    {
        "slug": "how-to-register",
        "title": "How to register",
        "language": "en",
        "category": "onboarding",
        "target_audience": "visitor",
        "keywords": "register, signup, school, tutor, parent",
        "related_services": "registration",
        "questions": ["How do I register?", "How to create an account?", "School registration link?"],
        "urls": [
            f"{HUB}/register/school",
            f"{HUB}/register/tutor",
            f"{HUB}/auth?mode=register",
        ],
        "source_reference": "registration_links tool",
        "priority": 85,
        "body": (
            f"Schools register at {HUB}/register/school. "
            f"Private tutors register at {HUB}/register/tutor. "
            f"Parents and learners create an account from {HUB}/auth?mode=register. "
            "The assistant cannot complete registration inside chat."
        ),
    },
    {
        "slug": "find-school-or-tutor",
        "title": "Find a school or private tutor",
        "language": "en",
        "category": "discovery",
        "target_audience": "parent",
        "keywords": "school, tutor, directory, find",
        "related_services": "schools,tutors",
        "questions": [
            "How do I find an Arabic school?",
            "Find a Quran tutor",
            "Where are the school listings?",
        ],
        "urls": [f"{HUB}/schools", f"{HUB}/tutors"],
        "source_reference": "public directory routes",
        "priority": 80,
        "body": (
            f"Browse publicly listed schools at {HUB}/schools and tutors at {HUB}/tutors. "
            "Share your city or country so the assistant can search live listings. "
            "Only published profiles are shown — the assistant never invents schools or ratings."
        ),
    },
    {
        "slug": "school-owner-services",
        "title": "School owner services",
        "language": "en",
        "category": "schools",
        "target_audience": "school",
        "keywords": "school management, modules, listing, homework, attendance",
        "related_services": "school-management,modules",
        "questions": [
            "What can schools do on Madrasti?",
            "School management modules",
            "How do I list my school?",
        ],
        "urls": [f"{HUB}/register/school", f"{HUB}/pricing"],
        "source_reference": "module catalog + school registration",
        "priority": 75,
        "body": (
            "School owners can register for a school listing and school management services. "
            "Available modules (fees, shop, payroll and others) and default prices come from the live "
            "module catalogue — ask the assistant to retrieve current modules rather than guessing. "
            f"Register at {HUB}/register/school and review packages at {HUB}/pricing."
        ),
    },
    {
        "slug": "private-tutor-registration",
        "title": "Become a private tutor",
        "language": "en",
        "category": "tutors",
        "target_audience": "tutor",
        "keywords": "tutor, verification, commission, register",
        "related_services": "tutors",
        "questions": ["How do I become a tutor?", "Tutor registration", "What commission do tutors pay?"],
        "urls": [f"{HUB}/register/tutor"],
        "source_reference": "tutor registration + HR default commission setting",
        "priority": 75,
        "body": (
            f"Private tutors register at {HUB}/register/tutor and complete verification as required by the platform. "
            "Platform default commission is stored in live finance settings and may differ per tutor — "
            "the assistant must look up the default and never invent a rate. "
            "Bookings and payouts follow platform processes after approval."
        ),
    },
    {
        "slug": "independent-learning",
        "title": "Independent Arabic and Quran learning",
        "language": "en",
        "category": "self-study",
        "target_audience": "learner",
        "keywords": "self study, arabic, quran, subscription, free quran",
        "related_services": "self-study,quran,arabic",
        "questions": [
            "How can my child learn Arabic independently?",
            "Is Quran memorisation free?",
            "Self Study subscriptions",
        ],
        "urls": [f"{HUB}/pricing", f"{HUB}/auth?mode=register"],
        "source_reference": "self_study entitlements + free_quran_countries",
        "priority": 80,
        "body": (
            "Independent learners can use Madrasti Self Study for Arabic and Quran pathways where enabled by administrators. "
            "Active plan names and prices must be retrieved from live Self Study plans — never invent prices. "
            "Quran may be free only in countries on the admin free list; the assistant must check eligibility by country code. "
            f"Create an account at {HUB}/auth?mode=register and see {HUB}/pricing for published packages."
        ),
    },
    {
        "slug": "refunds-and-policies",
        "title": "Refunds, privacy and safeguarding",
        "language": "en",
        "category": "policies",
        "target_audience": "customer",
        "keywords": "refund, privacy, safeguarding, terms, support",
        "related_services": "support,policies",
        "questions": [
            "What is the refund policy?",
            "How do I report a safeguarding concern?",
            "Contact support",
        ],
        "urls": [
            f"{HUB}/refunds",
            f"{HUB}/privacy",
            f"{HUB}/safeguarding",
            f"{HUB}/terms",
            f"{HUB}/contact",
            f"{HUB}/report",
        ],
        "source_reference": "legal document routes",
        "priority": 85,
        "body": (
            f"Refunds: {HUB}/refunds. Privacy: {HUB}/privacy. Terms: {HUB}/terms. "
            f"Safeguarding: {HUB}/safeguarding and email safeguarding@madrasti.online. "
            f"Report a concern: {HUB}/report. Contact: {HUB}/contact or support@madrasti.online. "
            "The assistant never processes refunds, cancellations or password resets in chat — a human must help."
        ),
    },
    {
        "slug": "support-hours",
        "title": "Support",
        "language": "en",
        "category": "cs",
        "target_audience": "customer",
        "keywords": "support, help, email",
        "related_services": "support",
        "questions": ["How do I contact support?", "I need technical help"],
        "urls": [f"{HUB}/contact"],
        "source_reference": "engagement seed",
        "priority": 70,
        "body": (
            "Email support@madrasti.online or use the contact page. "
            "The assistant cannot process refunds, cancellations, or password resets in chat. "
            "A human will take over when needed. For child safety concerns use the safeguarding process."
        ),
    },
]


async def main() -> None:
    async with AsyncSessionLocal() as db:
        n = 0
        for art in ARTICLES:
            exists = (
                await db.execute(select(EngagementKbArticle).where(EngagementKbArticle.slug == art["slug"]))
            ).scalar_one_or_none()
            if exists:
                # Refresh body/metadata for existing seed slugs without wiping admin edits to other fields
                # only if still the seed source
                if (exists.source_reference or "").startswith("public") or exists.source_reference in {
                    "registration_links tool",
                    "public directory routes",
                    "module catalog + school registration",
                    "tutor registration + HR default commission setting",
                    "self_study entitlements + free_quran_countries",
                    "legal document routes",
                    "engagement seed",
                    "public site + engagement seed",
                }:
                    exists.title = art["title"]
                    exists.body = art["body"]
                    exists.language = art["language"]
                    exists.category = art["category"]
                    exists.target_audience = art.get("target_audience")
                    exists.keywords = art.get("keywords")
                    exists.related_services = art.get("related_services")
                    exists.questions_json = json.dumps(art.get("questions") or [], ensure_ascii=False)
                    exists.urls_json = json.dumps(art.get("urls") or [], ensure_ascii=False)
                    exists.source_url = (art.get("urls") or [None])[0]
                    exists.source_reference = art.get("source_reference")
                    exists.priority = int(art.get("priority") or 50)
                    exists.status = "published"
                    kb_svc.sync_publication_flags(exists)
                    await kb_svc.upsert_embedding(db, exists)
                    n += 1
                continue
            row = EngagementKbArticle(
                slug=art["slug"],
                title=art["title"],
                body=art["body"],
                language=art["language"],
                category=art["category"],
                target_audience=art.get("target_audience"),
                keywords=art.get("keywords"),
                related_services=art.get("related_services"),
                questions_json=json.dumps(art.get("questions") or [], ensure_ascii=False),
                urls_json=json.dumps(art.get("urls") or [], ensure_ascii=False),
                source_url=(art.get("urls") or [None])[0],
                source_reference=art.get("source_reference"),
                priority=int(art.get("priority") or 50),
                status="published",
            )
            kb_svc.sync_publication_flags(row)
            db.add(row)
            await db.flush()
            await kb_svc.upsert_embedding(db, row)
            n += 1
        await db.commit()
    print("kb_seeded_or_updated", n)


if __name__ == "__main__":
    asyncio.run(main())
