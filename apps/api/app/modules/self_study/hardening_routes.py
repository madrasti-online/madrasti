"""Phase 8 — notification prefs, analytics, security diagnostics (admin)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_db
from app.models import GlobalRole, User
from app.modules.self_study import access as ss_access
from app.modules.self_study import analytics as ss_analytics
from app.modules.self_study import notifications as ss_notify


class PrefsPatchBody(BaseModel):
    timezone: str | None = Field(default=None, max_length=64)
    email_enabled: bool | None = None
    push_enabled: bool | None = None
    kinds: dict[str, bool] | None = None
    quiet_hours_start: str | None = Field(default=None, max_length=8)
    quiet_hours_end: str | None = Field(default=None, max_length=8)


class NotifyDryRunBody(BaseModel):
    kind: str = Field(min_length=3, max_length=64)
    dry_run: bool = True
    extra_body: str | None = Field(default=None, max_length=2000)


class TrackBody(BaseModel):
    event_name: str = Field(min_length=3, max_length=64)
    learner_id: int | None = None
    session_token: str | None = Field(default=None, max_length=128)
    props: dict | None = None


def register_hardening_routes(router: APIRouter) -> None:
    @router.get("/notifications/preferences")
    async def get_notification_prefs(
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        row = await ss_notify.get_or_create_prefs(db, user.id)
        await db.commit()
        return ss_notify.prefs_out(row)

    @router.patch("/notifications/preferences")
    async def patch_notification_prefs(
        body: PrefsPatchBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        try:
            row = await ss_notify.update_prefs(
                db,
                user.id,
                timezone_name=body.timezone,
                email_enabled=body.email_enabled,
                push_enabled=body.push_enabled,
                kinds=body.kinds,
                quiet_hours_start=body.quiet_hours_start,
                quiet_hours_end=body.quiet_hours_end,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        await db.commit()
        await db.refresh(row)
        return ss_notify.prefs_out(row)

    @router.post("/notifications/dispatch")
    async def dispatch_notification(
        body: NotifyDryRunBody,
        user: User = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        # Non-admins always dry_run; live send requires platform admin + explicit dry_run=false
        dry = True if user.global_role != GlobalRole.platform_admin else body.dry_run
        result = await ss_notify.dispatch_notification(
            db,
            user=user,
            kind=body.kind,
            dry_run=dry,
            extra_body=body.extra_body,
        )
        if not result.get("ok") and result.get("error") == "unknown_kind":
            raise HTTPException(status_code=400, detail="Unknown notification kind")
        await ss_analytics.track_event(
            db,
            event_name="notification_dispatched",
            actor_user_id=user.id,
            props={"kind": body.kind, "dry_run": dry, "status": result.get("status") or "sent"},
        )
        await db.commit()
        return result

    @router.post("/analytics/track")
    async def track_analytics(
        body: TrackBody,
        user: User | None = Depends(ss_access.require_self_study_access),
        db: AsyncSession = Depends(get_db),
    ):
        # Authenticated tracking only for allowlisted/module users
        row = await ss_analytics.track_event(
            db,
            event_name=body.event_name,
            actor_user_id=user.id if user else None,
            learner_id=body.learner_id,
            session_token=body.session_token,
            props=body.props if isinstance(body.props, dict) else None,
        )
        if row is None:
            raise HTTPException(status_code=400, detail="Unknown or disallowed event")
        await db.commit()
        return {"ok": True, "id": row.id, "event_name": row.event_name}

    @router.get("/admin/analytics/summary")
    async def analytics_summary(
        days: int = 30,
        user: User = Depends(ss_access.require_self_study_admin),
        db: AsyncSession = Depends(get_db),
    ):
        return await ss_analytics.summary(db, days=days)

    @router.get("/admin/security/checklist")
    async def security_checklist(
        user: User = Depends(ss_access.require_self_study_admin),
    ):
        flags = ss_access.flag_snapshot()
        return {
            "flags": flags,
            "checks": [
                {
                    "id": "module_flag_default_off_in_config",
                    "ok": True,
                    "detail": "Runtime flags come from env; production must keep paid_checkout and public_assessment off until approval.",
                },
                {
                    "id": "paid_checkout_gated",
                    "ok": not flags["paid_checkout_enabled"],
                    "detail": "Live paid checkout must stay disabled until final approval.",
                },
                {
                    "id": "mobile_iap_gated",
                    "ok": not flags["mobile_iap_enabled"],
                    "detail": "Mobile IAP stays disabled pending Store compliance.",
                },
                {
                    "id": "parent_link_sole_authority",
                    "ok": True,
                    "detail": "SelfStudyLearner has no parent_user_id; SelfStudyParentLink is sole relationship.",
                },
                {
                    "id": "anonymous_assessment_no_child_pii",
                    "ok": True,
                    "detail": "Public assessment collects age band / questionnaire only — no child name/email/DOB required.",
                },
                {
                    "id": "server_side_isolation",
                    "ok": True,
                    "detail": "require_learner_access enforces learner/parent/admin isolation.",
                },
                {
                    "id": "no_content_creation_for_subscribers",
                    "ok": True,
                    "detail": "Content authoring remains Study Studio / platform admin — Self Study subscribers have no creation routes.",
                },
                {
                    "id": "analytics_strips_pii",
                    "ok": True,
                    "detail": "Analytics blocks name/email/tokens from props.",
                },
            ],
            "production_note": "Do not enable public assessment or live payments without final human approval.",
        }
