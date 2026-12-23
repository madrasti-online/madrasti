"""Shared school inbox: every staff member sees the school's parent conversations, plus class broadcasts."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import get_current_user
from app.db.session import get_db
from app.models import DirectMessage, StudentProfile, User
from app.modules.school_tools.common import Ctx, active_enrollments, hub, notify, staff_ctx, users_by_email
from app.services.email_catalog import send_template
from app.modules.school_tools.people import office_emails


class ReadBody(BaseModel):
    email: str = Field(min_length=3, max_length=255)


class SendBody(BaseModel):
    to_email: str = Field(min_length=3, max_length=255)
    subject: str | None = Field(default=None, max_length=255)
    body: str = Field(min_length=1, max_length=5000)
    related_child: str | None = Field(default=None, max_length=200)
    require_confirmation: bool = False


class BroadcastBody(BaseModel):
    target: Literal["all", "class"] = "class"
    class_id: int | None = None
    subject: str = Field(min_length=1, max_length=255)
    body: str = Field(min_length=1, max_length=5000)
    require_confirmation: bool = False


def _conf(c: Any) -> dict[str, Any] | None:
    if c is None:
        return None
    return {
        "requires": True,
        "confirmed": c.confirmed_at is not None,
        "confirmed_at": c.confirmed_at.isoformat() if c.confirmed_at else None,
        "note": c.response_note,
    }


async def _children_by_email(db: AsyncSession, ctx: Ctx) -> dict[str, list[dict[str, Any]]]:
    enrolled = await active_enrollments(db, ctx.org.id)
    out: dict[str, list[dict[str, Any]]] = {}
    for s in (
        await db.execute(select(StudentProfile).where(StudentProfile.organisation_id == ctx.org.id, StudentProfile.status == "Active"))
    ).scalars().all():
        e = (s.guardian_email or "").strip().lower()
        if e:
            c = enrolled.get(s.id)
            out.setdefault(e, []).append({"id": s.id, "name": s.full_name, "class_id": c.id if c else None, "class_name": c.name if c else None, "guardian_name": s.guardian_name})
    return out


async def _deliver(
    db: AsyncSession,
    ctx: Ctx,
    *,
    sender: User,
    to_email: str,
    subject: str,
    body: str,
    related_child: str | None,
    require_confirmation: bool,
    account: User | None,
) -> DirectMessage:
    msg = DirectMessage(
        organisation_id=ctx.org.id,
        sender_user_id=sender.id,
        recipient_email=to_email,
        subject=subject[:255],
        body=body,
        related_child=(related_child or None) and related_child[:200],
        is_read=False,
    )
    db.add(msg)
    await db.flush()
    if require_confirmation:
        from app.modules.tutor_tools import MessageConfirmation

        db.add(MessageConfirmation(message_id=msg.id, requested_by_user_id=sender.id))
    notify(
        db,
        account.id if account else None,
        title=f"{ctx.org.name}: {subject}"[:200],
        body=("Please confirm you have read this. " if require_confirmation else "") + body[:300],
        kind="school_message",
    )
    send_template(
        "school_message",
        to_email,
        sender_name=sender.full_name or ctx.org.name,
        school_name=ctx.org.name,
        subject=subject,
        message=body,
        needs_confirmation="yes" if require_confirmation else "",
        url=hub("/dashboard/messages"),
    )
    return msg


def register_inbox(router: APIRouter) -> None:
    @router.get("/inbox")
    async def school_inbox(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="messages")
        ctx.require_scope("parent_messages")
        staff_ids, office = await office_emails(db, ctx)
        rows = (
            await db.execute(
                select(DirectMessage)
                .where(
                    or_(
                        DirectMessage.organisation_id == ctx.org.id,
                        DirectMessage.sender_user_id.in_(list(staff_ids) or [0]),
                        func.lower(DirectMessage.recipient_email).in_(list(office) or [""]),
                    )
                )
                .order_by(DirectMessage.created_at.asc())
                .limit(1500)
            )
        ).scalars().all()
        from app.modules.tutor_tools import MessageConfirmation

        confs = {
            c.message_id: c
            for c in (
                await db.execute(select(MessageConfirmation).where(MessageConfirmation.message_id.in_([m.id for m in rows] or [0])))
            ).scalars().all()
        }
        people = {
            u.id: u
            for u in (
                await db.execute(select(User).where(User.id.in_(list({m.sender_user_id for m in rows}) or [0])))
            ).scalars().all()
        }
        kids = await _children_by_email(db, ctx)
        class_filter = ctx.class_ids
        threads: dict[str, dict[str, Any]] = {}
        for m in rows:
            sender = people.get(m.sender_user_id)
            from_school = m.sender_user_id in staff_ids
            to = (m.recipient_email or "").lower()
            if from_school:
                if to in office:
                    continue  # staff-to-staff note, not a parent conversation
                other = to
            else:
                if to not in office:
                    continue  # parent writing to someone outside this school
                other = (sender.email or "").lower() if sender else ""
            if not other:
                continue
            if class_filter is not None:
                ch = kids.get(other, [])
                if not any(k["class_id"] in class_filter for k in ch) and not (from_school and m.sender_user_id == user.id):
                    continue
            t = threads.setdefault(
                other,
                {
                    "email": other,
                    "name": None,
                    "unread": 0,
                    "last_at": None,
                    "last_preview": "",
                    "child": None,
                    "children": kids.get(other, []),
                    "messages": [],
                },
            )
            if not from_school and sender is not None:
                t["name"] = sender.full_name
            t["messages"].append(
                {
                    "id": m.id,
                    "mine": from_school,
                    "author": (sender.full_name if sender else None) if from_school else None,
                    "subject": m.subject,
                    "body": m.body,
                    "related_child": m.related_child,
                    "is_read": bool(m.is_read) or from_school,
                    "created_at": m.created_at.isoformat() if m.created_at else None,
                    "confirmation": _conf(confs.get(m.id)),
                }
            )
            if not from_school and not m.is_read:
                t["unread"] += 1
            t["last_at"] = m.created_at.isoformat() if m.created_at else t["last_at"]
            t["last_preview"] = (m.body or "")[:120]
            if m.related_child:
                t["child"] = m.related_child
        missing = [e for e, t in threads.items() if not t["name"]]
        if missing:
            for e, u in (await users_by_email(db, set(missing))).items():
                if e in threads:
                    threads[e]["name"] = u.full_name
        for e, t in threads.items():
            if not t["name"]:
                ch = t["children"]
                t["name"] = (ch[0].get("guardian_name") if ch else None) or t["child"] or e
        ordered = sorted(threads.values(), key=lambda x: x["last_at"] or "", reverse=True)
        return {"threads": ordered, "unread": sum(t["unread"] for t in ordered), "office_email": ctx.org.email}

    @router.post("/inbox/read")
    async def school_inbox_read(body: ReadBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="messages")
        _, office = await office_emails(db, ctx)
        other = (await users_by_email(db, {body.email.strip().lower()})).get(body.email.strip().lower())
        if other is None or not office:
            return {"ok": True, "marked": 0}
        rows = (
            await db.execute(
                select(DirectMessage).where(
                    DirectMessage.sender_user_id == other.id,
                    func.lower(DirectMessage.recipient_email).in_(list(office)),
                    DirectMessage.is_read.is_(False),
                )
            )
        ).scalars().all()
        for m in rows:
            m.is_read = True
        await db.commit()
        return {"ok": True, "marked": len(rows)}

    @router.post("/inbox/send", status_code=201)
    async def school_send(body: SendBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="messages")
        to = body.to_email.strip().lower()
        if "@" not in to:
            raise HTTPException(status_code=400, detail="Enter a valid email")
        account = (await users_by_email(db, {to})).get(to)
        msg = await _deliver(
            db,
            ctx,
            sender=user,
            to_email=to,
            subject=(body.subject or "").strip() or f"Message from {ctx.org.name}",
            body=body.body.strip(),
            related_child=body.related_child,
            require_confirmation=body.require_confirmation,
            account=account,
        )
        await db.commit()
        return {"ok": True, "id": msg.id, "in_app": account is not None}

    @router.get("/contacts")
    async def school_contacts(db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="messages")
        kids = await _children_by_email(db, ctx)
        accounts = await users_by_email(db, set(kids))
        parents = []
        for e, ch in sorted(kids.items(), key=lambda kv: (kv[1][0].get("guardian_name") or kv[0]).lower()):
            if ctx.class_ids is not None and not any(k["class_id"] in ctx.class_ids for k in ch):
                continue
            u = accounts.get(e)
            parents.append(
                {
                    "email": e,
                    "name": (u.full_name if u else None) or ch[0].get("guardian_name") or e,
                    "on_app": u is not None,
                    "children": [{"id": k["id"], "name": k["name"], "class_name": k["class_name"]} for k in ch],
                }
            )
        from app.models import ClassGroup

        classes = (await db.execute(select(ClassGroup).where(ClassGroup.organisation_id == ctx.org.id).order_by(ClassGroup.name))).scalars().all()
        return {
            "parents": parents,
            "classes": [{"id": c.id, "name": c.name} for c in classes if ctx.can_class(c.id)],
            "can_broadcast_all": ctx.manager,
        }

    @router.post("/messages/broadcast", status_code=201)
    async def broadcast(body: BroadcastBody, db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)) -> dict:
        ctx = await staff_ctx(db, user, module="messages")
        ctx.require_scope("announcements")
        if body.target == "all":
            ctx.require_manager()
        else:
            if not body.class_id:
                raise HTTPException(status_code=400, detail="Choose a class")
            ctx.require_class(body.class_id)
        kids = await _children_by_email(db, ctx)
        targets: dict[str, list[str]] = {}
        for e, ch in kids.items():
            names = [k["name"] for k in ch if body.target == "all" or k["class_id"] == body.class_id]
            if names:
                targets[e] = names
        if not targets:
            raise HTTPException(status_code=400, detail="No parents with an email in this group")
        accounts = await users_by_email(db, set(targets))
        for e, names in targets.items():
            await _deliver(
                db,
                ctx,
                sender=user,
                to_email=e,
                subject=body.subject.strip(),
                body=body.body.strip(),
                related_child=", ".join(names),
                require_confirmation=body.require_confirmation,
                account=accounts.get(e),
            )
        await db.commit()
        return {
            "ok": True,
            "sent": len(targets),
            "in_app": sum(1 for e in targets if e in accounts),
            "sent_at": datetime.now(timezone.utc).isoformat(),
        }
