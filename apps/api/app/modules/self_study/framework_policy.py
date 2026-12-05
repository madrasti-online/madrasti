"""Published framework versions that actually control engine behaviour."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.self_study_curriculum import SelfStudyFrameworkVersion
from app.modules.self_study import objective_graph as ograph
from app.modules.self_study import proficiency_mapping as pmap

# In-process cache of active policy (reset on publish/rollback)
_ACTIVE: dict[str, dict[str, Any]] = {}


DEFAULT_ARABIC_POLICY = {
    "product": "arabic",
    "graph_version": ograph.GRAPH_VERSION,
    "mapping_version": pmap.MAPPING_VERSION,
    "review_every_n_lessons": 4,
    "monthly_after_days": 28,
    "thresholds_provisional": True,
    "allow_client_reported_mastery": False,
    "reinforcement_from_placement_weakness": True,
    "hard_prerequisites": True,
}


DEFAULT_QURAN_POLICY = {
    "product": "quran",
    "thresholds_provisional": True,
    "priors_auto_master": False,
    "require_baseline_revision_for_unverified_priors": True,
    "sabaq_sabqi_manzil": True,
    "no_tajweed_certification": True,
}


def validate_policy_payload(product: str, payload: dict[str, Any]) -> list[str]:
    errors: list[str] = []
    if product not in ("arabic", "quran"):
        errors.append("product must be arabic|quran")
    if not isinstance(payload, dict):
        errors.append("payload must be an object")
        return errors
    if payload.get("allow_client_reported_mastery") is True:
        errors.append("allow_client_reported_mastery cannot be true (integrity rule)")
    if product == "quran" and payload.get("priors_auto_master") is True:
        errors.append("priors_auto_master cannot be true (D6)")
    if product == "arabic" and payload.get("hard_prerequisites") is False:
        errors.append("hard_prerequisites=false rejected until educator approval of alternate policy")
    # Unapproved numeric thresholds must remain flagged provisional
    if payload.get("thresholds_provisional") is False and not payload.get("educator_approved_thresholds"):
        errors.append("thresholds_provisional=false requires educator_approved_thresholds=true")
    return errors


async def load_published(db: AsyncSession, product: str) -> dict[str, Any]:
    if product in _ACTIVE:
        return _ACTIVE[product]
    row = (
        await db.execute(
            select(SelfStudyFrameworkVersion)
            .where(
                SelfStudyFrameworkVersion.product == product,
                SelfStudyFrameworkVersion.status == "published",
            )
            .order_by(SelfStudyFrameworkVersion.published_at.desc(), SelfStudyFrameworkVersion.id.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    base = dict(DEFAULT_ARABIC_POLICY if product == "arabic" else DEFAULT_QURAN_POLICY)
    if row:
        try:
            payload = json.loads(row.payload_json or "{}")
        except json.JSONDecodeError:
            payload = {}
        if isinstance(payload, dict):
            base.update(payload)
        base["framework_version_id"] = row.id
        base["framework_version"] = row.version
    _ACTIVE[product] = base
    return base


def clear_cache(product: str | None = None) -> None:
    if product:
        _ACTIVE.pop(product, None)
    else:
        _ACTIVE.clear()


async def arabic_policy(db: AsyncSession) -> dict[str, Any]:
    return await load_published(db, "arabic")


async def quran_policy(db: AsyncSession) -> dict[str, Any]:
    return await load_published(db, "quran")


def review_every_n(policy: dict[str, Any]) -> int:
    try:
        return max(2, int(policy.get("review_every_n_lessons") or 4))
    except (TypeError, ValueError):
        return 4
