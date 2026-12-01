"""Lightweight column adds for local MariaDB (no full Alembic migration yet)."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection


async def _existing_columns(conn: AsyncConnection, table: str) -> set[str]:
    checks = await conn.execute(
        text(
            """
            SELECT COLUMN_NAME FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table
            """
        ),
        {"table": table},
    )
    return {row[0] for row in checks.fetchall()}


async def ensure_invite_columns(conn: AsyncConnection) -> None:
    existing = await _existing_columns(conn, "school_invites")
    alters: list[str] = []
    if "short_code" not in existing:
        alters.append("ADD COLUMN short_code VARCHAR(16) NULL UNIQUE")
    if "purpose" not in existing:
        alters.append("ADD COLUMN purpose VARCHAR(32) NOT NULL DEFAULT 'register'")
    if "listing_id" not in existing:
        alters.append("ADD COLUMN listing_id INT NULL")
    if "contact_phone" not in existing:
        alters.append("ADD COLUMN contact_phone VARCHAR(64) NULL")
    if "template_key" not in existing:
        alters.append("ADD COLUMN template_key VARCHAR(64) NULL")
    for clause in alters:
        await conn.execute(text(f"ALTER TABLE school_invites {clause}"))

    claim_cols = await _existing_columns(conn, "claim_requests")
    if claim_cols:
        claim_alters: list[str] = []
        if "admin_note" not in claim_cols:
            claim_alters.append("ADD COLUMN admin_note TEXT NULL")
        if "invite_id" not in claim_cols:
            claim_alters.append("ADD COLUMN invite_id INT NULL")
        if "resolved_at" not in claim_cols:
            claim_alters.append("ADD COLUMN resolved_at DATETIME NULL")
        for clause in claim_alters:
            await conn.execute(text(f"ALTER TABLE claim_requests {clause}"))

    org_cols = await _existing_columns(conn, "organisations")
    if org_cols:
        if "details_json" not in org_cols:
            await conn.execute(text("ALTER TABLE organisations ADD COLUMN details_json TEXT NULL"))
        if "join_code" not in org_cols:
            await conn.execute(text("ALTER TABLE organisations ADD COLUMN join_code VARCHAR(16) NULL UNIQUE"))
            await conn.execute(text("CREATE INDEX ix_organisations_join_code ON organisations (join_code)"))
        if "is_featured" not in org_cols:
            await conn.execute(text("ALTER TABLE organisations ADD COLUMN is_featured TINYINT(1) NOT NULL DEFAULT 0"))
        org_profile_alters: list[str] = []
        if "phone" not in org_cols:
            org_profile_alters.append("ADD COLUMN phone VARCHAR(64) NULL")
        if "email" not in org_cols:
            org_profile_alters.append("ADD COLUMN email VARCHAR(255) NULL")
        if "website" not in org_cols:
            org_profile_alters.append("ADD COLUMN website VARCHAR(255) NULL")
        if "logo_url" not in org_cols:
            org_profile_alters.append("ADD COLUMN logo_url VARCHAR(500) NULL")
        if "cover_image_url" not in org_cols:
            org_profile_alters.append("ADD COLUMN cover_image_url VARCHAR(500) NULL")
        if "gallery_json" not in org_cols:
            org_profile_alters.append("ADD COLUMN gallery_json TEXT NULL")
        if "currency" not in org_cols:
            org_profile_alters.append("ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'gbp'")
        for clause in org_profile_alters:
            await conn.execute(text(f"ALTER TABLE organisations {clause}"))

    tutor_cols = await _existing_columns(conn, "tutor_profiles")
    if tutor_cols:
        if "is_featured" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN is_featured TINYINT(1) NOT NULL DEFAULT 0"))
        if "rate_from_gbp" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN rate_from_gbp NUMERIC(10,2) NULL"))
        if "currency" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'gbp'"))
        if "photo_url" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN photo_url VARCHAR(500) NULL"))
        if "cert_docs_json" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN cert_docs_json TEXT NULL"))
        if "bank_details_json" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN bank_details_json TEXT NULL"))
        if "payout_requests_json" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN payout_requests_json TEXT NULL"))

    fee_cols = await _existing_columns(conn, "fee_invoices")
    if fee_cols and "currency" not in fee_cols:
        await conn.execute(text("ALTER TABLE fee_invoices ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'gbp'"))

    sub_cols = await _existing_columns(conn, "school_subscriptions")
    if sub_cols and "package_id" not in sub_cols:
        await conn.execute(text("ALTER TABLE school_subscriptions ADD COLUMN package_id INT NULL"))
        await conn.execute(text("CREATE INDEX ix_school_subscriptions_package_id ON school_subscriptions (package_id)"))

    app_cols = await _existing_columns(conn, "tutor_applications")
    if app_cols:
        app_alters: list[str] = []
        if "form_json" not in app_cols:
            app_alters.append("ADD COLUMN form_json TEXT NULL")
        if "documents_json" not in app_cols:
            app_alters.append("ADD COLUMN documents_json TEXT NULL")
        for clause in app_alters:
            await conn.execute(text(f"ALTER TABLE tutor_applications {clause}"))

    order_cols = await _existing_columns(conn, "marketplace_orders")
    if order_cols:
        order_alters: list[str] = []
        if "payment_provider" not in order_cols:
            order_alters.append("ADD COLUMN payment_provider VARCHAR(32) NULL")
        if "payment_ref" not in order_cols:
            order_alters.append("ADD COLUMN payment_ref VARCHAR(255) NULL")
        if "paid_at" not in order_cols:
            order_alters.append("ADD COLUMN paid_at DATETIME NULL")
        for clause in order_alters:
            await conn.execute(text(f"ALTER TABLE marketplace_orders {clause}"))
        if "payment_ref" not in order_cols:
            await conn.execute(text("CREATE INDEX ix_marketplace_orders_payment_ref ON marketplace_orders (payment_ref)"))

    tpl_cols = await _existing_columns(conn, "email_templates")
    if tpl_cols and "from_mailbox" not in tpl_cols:
        await conn.execute(
            text("ALTER TABLE email_templates ADD COLUMN from_mailbox VARCHAR(32) NOT NULL DEFAULT 'noreply'")
        )

    class_cols = await _existing_columns(conn, "class_groups")
    if class_cols:
        if "teacher_user_id" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN teacher_user_id INT NULL"))
            await conn.execute(text("CREATE INDEX ix_class_groups_teacher_user_id ON class_groups (teacher_user_id)"))
        if "assistant_user_id" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN assistant_user_id INT NULL"))
            await conn.execute(text("CREATE INDEX ix_class_groups_assistant_user_id ON class_groups (assistant_user_id)"))
        if "assistant_name" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN assistant_name VARCHAR(200) NULL"))
        if "description" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN description TEXT NULL"))
        if "academic_year_id" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN academic_year_id INT NULL"))
            await conn.execute(
                text("CREATE INDEX ix_class_groups_academic_year_id ON class_groups (academic_year_id)")
            )
        if "start_date" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN start_date DATE NULL"))
        if "end_date" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN end_date DATE NULL"))
        if "semester_fees_json" not in class_cols:
            await conn.execute(text("ALTER TABLE class_groups ADD COLUMN semester_fees_json TEXT NULL"))

    tutor_cols = await _existing_columns(conn, "tutor_profiles")
    if tutor_cols:
        if "availability_slots_json" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN availability_slots_json TEXT NULL"))
        if "timezone" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN timezone VARCHAR(64) NOT NULL DEFAULT 'UTC'"))
        if "first_name" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN first_name VARCHAR(100) NULL"))
        if "last_name" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN last_name VARCHAR(100) NULL"))
        if "date_of_birth" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN date_of_birth DATE NULL"))
        if "details_json" not in tutor_cols:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN details_json TEXT NULL"))

    offering_cols = await _existing_columns(conn, "tutor_offerings")
    if offering_cols:
        if "start_time" not in offering_cols:
            await conn.execute(text("ALTER TABLE tutor_offerings ADD COLUMN start_time VARCHAR(8) NULL"))
        if "end_time" not in offering_cols:
            await conn.execute(text("ALTER TABLE tutor_offerings ADD COLUMN end_time VARCHAR(8) NULL"))
        if "days_of_week" not in offering_cols:
            await conn.execute(text("ALTER TABLE tutor_offerings ADD COLUMN days_of_week VARCHAR(64) NULL"))
        if "notes" not in offering_cols:
            await conn.execute(text("ALTER TABLE tutor_offerings ADD COLUMN notes TEXT NULL"))

    student_cols = await _existing_columns(conn, "student_profiles")
    if student_cols:
        if "photo_url" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN photo_url VARCHAR(500) NULL"))
        if "date_of_birth" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN date_of_birth DATE NULL"))
        if "first_name" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN first_name VARCHAR(100) NULL"))
        if "last_name" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN last_name VARCHAR(100) NULL"))
        if "address" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN address VARCHAR(500) NULL"))
        if "country" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN country VARCHAR(64) NULL"))

    fee_cols = await _existing_columns(conn, "fee_invoices")
    if fee_cols and "student_id" not in fee_cols:
        await conn.execute(text("ALTER TABLE fee_invoices ADD COLUMN student_id INT NULL"))

    staff_prof_cols = await _existing_columns(conn, "school_staff_profiles")
    if staff_prof_cols:
        if "linked_teacher_user_id" not in staff_prof_cols:
            await conn.execute(
                text("ALTER TABLE school_staff_profiles ADD COLUMN linked_teacher_user_id INT NULL")
            )
        if "assistant_tasks_json" not in staff_prof_cols:
            await conn.execute(
                text("ALTER TABLE school_staff_profiles ADD COLUMN assistant_tasks_json TEXT NULL")
            )

    invite_cols = await _existing_columns(conn, "teacher_invites")
    if invite_cols and "role" not in invite_cols:
        await conn.execute(
            text("ALTER TABLE teacher_invites ADD COLUMN role VARCHAR(32) NOT NULL DEFAULT 'teacher'")
        )

    # Expand memberships.role ENUM to include assistant (MariaDB / MySQL)
    try:
        await conn.execute(
            text(
                "ALTER TABLE memberships MODIFY COLUMN role "
                "ENUM('school_admin','school_manager','accountant','teacher','assistant','parent','student') "
                "NOT NULL"
            )
        )
    except Exception:
        pass

    # Ensure teaching-language "Others" exists for tutor registration multi-select
    teach_cols = await _existing_columns(conn, "teaching_catalog_options")
    if teach_cols:
        exists = (
            await conn.execute(
                text(
                    "SELECT id FROM teaching_catalog_options "
                    "WHERE category='language' AND (code='others' OR label='Others') LIMIT 1"
                )
            )
        ).first()
        if not exists:
            await conn.execute(
                text(
                    "INSERT INTO teaching_catalog_options "
                    "(category, label, code, is_active, sort_order) "
                    "VALUES ('language', 'Others', 'others', 1, 9990)"
                )
            )

    user_cols = await _existing_columns(conn, "users")
    if user_cols:
        user_alters: list[str] = []
        if "phone" not in user_cols:
            user_alters.append("ADD COLUMN phone VARCHAR(64) NULL")
        if "country_code" not in user_cols:
            user_alters.append("ADD COLUMN country_code VARCHAR(2) NULL")
        for clause in user_alters:
            await conn.execute(text(f"ALTER TABLE users {clause}"))

    # teacher_invites / parent_meetings via Base.metadata.create_all when missing
