"""Shared tutor booking scope for room discovery, admission, recordings and notifications."""
from sqlalchemy import and_, func, or_, select, union
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LiveClassSession, StudentProfile, TutorBooking, TutorOffering, User


def confirmed_booking_access(user: User, *, child: StudentProfile | None = None):
    # Membership is materialised only when the invite is accepted. A pending
    # invite to the same email is not an entitlement.
    from app.modules.tutor_tools import TutorBookingMember

    owner = TutorBooking.parent_user_id == user.id
    if user.email:
        # Older bookings may have only an email. Do not let a stale email
        # override a different, explicitly bound owner.
        owner = or_(owner, and_(TutorBooking.parent_user_id.is_(None),
                                func.lower(TutorBooking.parent_email) == user.email.lower()))
    memberships = select(TutorBookingMember.booking_id)
    member = TutorBooking.id.in_(memberships.where(TutorBookingMember.user_id == user.id))
    access = and_(TutorBooking.status == "Confirmed", or_(owner, member))
    if child is None:
        return access
    # `child` was already verified to belong to the dashboard user. Prefer a
    # linked child identity; only use the legacy booking label when no link
    # exists to distinguish siblings.
    legacy_child = TutorBooking.student_name == child.full_name
    if child.user_id is None:
        return and_(access, legacy_child)
    child_member = TutorBooking.id.in_(memberships.where(TutorBookingMember.user_id == child.user_id))
    return and_(access, or_(child_member, and_(legacy_child, TutorBooking.id.not_in(memberships))))


def _session_matches_offering():
    # An offering-backed room requires BOTH IDs. Ad-hoc sessions deliberately
    # have no offering_id and historically served the tutor's confirmed families.
    # That fallback never applies to another offering's room or another tutor.
    return and_(
        TutorOffering.tutor_profile_id == LiveClassSession.tutor_profile_id,
        or_(LiveClassSession.offering_id.is_(None), LiveClassSession.offering_id == TutorOffering.id),
    )


def booked_session_scope(user: User, *, child: StudentProfile | None = None):
    stmt = (select(TutorBooking.id).join(TutorOffering, TutorBooking.offering_id == TutorOffering.id)
            .where(confirmed_booking_access(user, child=child), _session_matches_offering()))
    return stmt.correlate(LiveClassSession).exists()


async def has_booked_session(db: AsyncSession, user: User, session_id: int) -> bool:
    return bool(await db.scalar(select(LiveClassSession.id).where(
        LiveClassSession.id == session_id, booked_session_scope(user),
    )))


async def booked_session_recipients(db: AsyncSession, session_id: int) -> set[int]:
    from app.modules.tutor_tools import TutorBookingMember

    matched = (select(TutorBooking.id, TutorBooking.parent_user_id, TutorBooking.parent_email)
               .join(TutorOffering, TutorBooking.offering_id == TutorOffering.id)
               .join(LiveClassSession, _session_matches_offering())
               .where(LiveClassSession.id == session_id, TutorBooking.status == "Confirmed").subquery())
    owners = select(matched.c.parent_user_id).where(matched.c.parent_user_id.is_not(None))
    legacy = (select(User.id).join(matched, func.lower(User.email) == func.lower(matched.c.parent_email))
              .where(matched.c.parent_user_id.is_(None)))
    members = select(TutorBookingMember.user_id).join(matched, matched.c.id == TutorBookingMember.booking_id)
    return set(await db.scalars(union(owners, legacy, members)))
