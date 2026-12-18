"""School room audiences. A null class ID means school-wide, never 'any class'."""
from sqlalchemy import and_, func, literal, or_, select, union

from app.models import ClassGroup, Enrollment, GlobalRole, LiveClassSession as S, Membership, MembershipRole as R, StudentProfile, User


def _hosts(org, group):
    assigned = select(ClassGroup.teacher_user_id).where(
        ClassGroup.id == group, ClassGroup.organisation_id == org,
    ).correlate(S)
    return select(Membership.user_id).where(
        Membership.organisation_id == org,
        or_(Membership.role.in_((R.school_admin, R.school_manager)),
            and_(Membership.role == R.teacher, or_(group.is_(None), Membership.user_id.in_(assigned)))),
    ).correlate(S)


def school_host_scope(user):
    if user.global_role == GlobalRole.platform_admin:
        return S.organisation_id.is_not(None)
    return _hosts(S.organisation_id, S.class_group_id).where(Membership.user_id == user.id).exists()


async def school_host(db, user, org_id, group_id):
    if not org_id:
        return False
    return user.global_role == GlobalRole.platform_admin or bool(await db.scalar(
        _hosts(org_id, literal(group_id)).where(Membership.user_id == user.id).limit(1)
    ))


def active_roster(org, group):
    return (select(StudentProfile).join(Enrollment, Enrollment.student_id == StudentProfile.id)
            .join(ClassGroup, ClassGroup.id == Enrollment.class_group_id)
            .where(ClassGroup.id == group, ClassGroup.organisation_id == org,
                   StudentProfile.organisation_id == ClassGroup.organisation_id,
                   Enrollment.status == "Active", StudentProfile.status == "Active")
            .correlate(S))


def pupil_or_guardian(user, role=None):
    from app.services.family import parent_owns_student_clause

    pupil = StudentProfile.user_id == user.id
    guardian = parent_owns_student_clause(user)
    return pupil if role == "student" else guardian if role == "parent" else or_(pupil, guardian)


def school_attendee_scope(user, *, role=None, child=None):
    # School profiles support optional student logins. A guardian's actual
    # contact link is enough for that child's class, not the rest of the school.
    roster = active_roster(S.organisation_id, S.class_group_id).where(pupil_or_guardian(user, role))
    memberships = select(Membership.organisation_id).where(Membership.user_id == user.id)
    if role:
        memberships = memberships.where(Membership.role == R(role))
    if child is not None:
        memberships = memberships.where(Membership.organisation_id == child.organisation_id)
        roster = roster.where(StudentProfile.id == child.id)
    return or_(and_(S.class_group_id.is_(None), S.organisation_id.in_(memberships)), roster.exists())


async def school_recipients(db, session):
    org, group = session.organisation_id, session.class_group_id
    if group is None:
        audience = select(Membership.user_id).where(Membership.organisation_id == org)
    else:
        roster = active_roster(org, group).subquery()
        audience = union(
            _hosts(org, literal(group)),
            select(roster.c.user_id).where(roster.c.user_id.is_not(None)),
            select(User.id).join(roster, func.lower(roster.c.guardian_email) == func.lower(User.email)),
        )
    # Distinct accounts, even if a guardian has multiple children/roles. Global
    # oversight alone doesn't subscribe a platform administrator to school alerts.
    return set(await db.scalars(select(User.id).where(User.is_active.is_(True), User.id.in_(audience))))
