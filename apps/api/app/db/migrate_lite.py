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


async def ensure_family_links(conn: AsyncConnection) -> None:
    """Parent-owned children, username logins, and tutor booking child links."""
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS family_children (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              parent_user_id INT NOT NULL,
              full_name VARCHAR(200) NOT NULL,
              user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_family_child_user (user_id),
              INDEX ix_family_children_parent (parent_user_id)
            )
            """
        )
    )
    user_cols = await _existing_columns(conn, "users")
    if user_cols and "username" not in user_cols:
        await conn.execute(text("ALTER TABLE users ADD COLUMN username VARCHAR(32) NULL UNIQUE"))
    student_cols = await _existing_columns(conn, "student_profiles")
    if student_cols:
        if "parent_user_id" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN parent_user_id INT NULL"))
        if "family_child_id" not in student_cols:
            await conn.execute(text("ALTER TABLE student_profiles ADD COLUMN family_child_id INT NULL"))
        await conn.execute(
            text(
                """
                UPDATE student_profiles s
                JOIN users u ON LOWER(u.email) = LOWER(s.guardian_email)
                SET s.parent_user_id = u.id
                WHERE s.parent_user_id IS NULL
                  AND s.guardian_email IS NOT NULL
                  AND s.guardian_email <> ''
                """
            )
        )
    booking_cols = await _existing_columns(conn, "tutor_bookings")
    if booking_cols:
        if "family_child_id" not in booking_cols:
            await conn.execute(text("ALTER TABLE tutor_bookings ADD COLUMN family_child_id INT NULL"))
        if "student_id" not in booking_cols:
            await conn.execute(text("ALTER TABLE tutor_bookings ADD COLUMN student_id INT NULL"))
    learner_cols = await _existing_columns(conn, "self_study_learners")
    if learner_cols and "family_child_id" not in learner_cols:
        await conn.execute(text("ALTER TABLE self_study_learners ADD COLUMN family_child_id INT NULL"))


async def ensure_school_subscription_billing(conn: AsyncConnection) -> None:
    org_cols = await _existing_columns(conn, "organisations")
    if org_cols and "school_trial_started_on" not in org_cols:
        await conn.execute(text("ALTER TABLE organisations ADD COLUMN school_trial_started_on VARCHAR(16) NULL"))
        org_cols.add("school_trial_started_on")
    if org_cols and "school_trial_notified" not in org_cols:
        await conn.execute(text("ALTER TABLE organisations ADD COLUMN school_trial_notified VARCHAR(32) NULL"))
    cols = await _existing_columns(conn, "school_subscriptions")
    if not cols:
        return
    if "grandfather_modules_json" not in cols:
        await conn.execute(text("ALTER TABLE school_subscriptions ADD COLUMN grandfather_modules_json TEXT NULL"))
    if "stripe_subscription_id" not in cols:
        await conn.execute(text("ALTER TABLE school_subscriptions ADD COLUMN stripe_subscription_id VARCHAR(128) NULL"))
    if "stripe_customer_id" not in cols:
        await conn.execute(text("ALTER TABLE school_subscriptions ADD COLUMN stripe_customer_id VARCHAR(128) NULL"))
        cols.add("stripe_customer_id")
    if "cancel_at_period_end" not in cols:
        await conn.execute(text("ALTER TABLE school_subscriptions ADD COLUMN cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0"))
    grant_cols = await _existing_columns(conn, "school_module_grants")
    if grant_cols and "cancel_at_period_end" not in grant_cols:
        await conn.execute(text("ALTER TABLE school_module_grants ADD COLUMN cancel_at_period_end TINYINT(1) NOT NULL DEFAULT 0"))
    live_cols = await _existing_columns(conn, "live_class_agreements")
    if live_cols and "cancel_on" not in live_cols:
        await conn.execute(text("ALTER TABLE live_class_agreements ADD COLUMN cancel_on VARCHAR(16) NULL"))
    family_cols = await _existing_columns(conn, "family_children")
    if family_cols and "pin_hash" not in family_cols:
        await conn.execute(text("ALTER TABLE family_children ADD COLUMN pin_hash VARCHAR(255) NULL"))
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS kids_mode_requests (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              parent_user_id INT NOT NULL,
              family_child_id INT NOT NULL,
              poll_token_hash VARCHAR(255) NOT NULL,
              device_label VARCHAR(120) NOT NULL DEFAULT 'Phone',
              status VARCHAR(16) NOT NULL DEFAULT 'pending',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              decided_at DATETIME NULL,
              INDEX ix_kids_mode_parent (parent_user_id),
              INDEX ix_kids_mode_child (family_child_id),
              INDEX ix_kids_mode_status (status)
            )
            """
        )
    )


async def ensure_account_identity(conn: AsyncConnection) -> None:
    """Account kind, journeys, parent PIN, and assistant class scope."""
    user_cols = await _existing_columns(conn, "users")
    if user_cols:
        if "account_kind" not in user_cols:
            await conn.execute(text("ALTER TABLE users ADD COLUMN account_kind VARCHAR(32) NULL"))
        if "active_journeys_json" not in user_cols:
            await conn.execute(text("ALTER TABLE users ADD COLUMN active_journeys_json TEXT NULL"))
        if "parent_pin_hash" not in user_cols:
            await conn.execute(text("ALTER TABLE users ADD COLUMN parent_pin_hash VARCHAR(255) NULL"))
    staff_cols = await _existing_columns(conn, "school_staff_profiles")
    if staff_cols and "assistant_class_ids_json" not in staff_cols:
        await conn.execute(text("ALTER TABLE school_staff_profiles ADD COLUMN assistant_class_ids_json TEXT NULL"))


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
        if "management_demo" not in org_cols:
            await conn.execute(
                text("ALTER TABLE organisations ADD COLUMN management_demo TINYINT(1) NOT NULL DEFAULT 0")
            )
        if "approval_status" not in org_cols:
            await conn.execute(
                text("ALTER TABLE organisations ADD COLUMN approval_status VARCHAR(16) NOT NULL DEFAULT 'approved'")
            )
        if "approval_note" not in org_cols:
            await conn.execute(text("ALTER TABLE organisations ADD COLUMN approval_note TEXT NULL"))
        if "submitted_at" not in org_cols:
            await conn.execute(text("ALTER TABLE organisations ADD COLUMN submitted_at DATETIME NULL"))
        if "published_at" not in org_cols:
            await conn.execute(text("ALTER TABLE organisations ADD COLUMN published_at DATETIME NULL"))
            await conn.execute(
                text(
                    "UPDATE organisations SET published_at = COALESCE(created_at, UTC_TIMESTAMP()) "
                    "WHERE published_at IS NULL"
                )
            )
        hr_org_alters: list[str] = []
        if "frappe_company" not in org_cols:
            hr_org_alters.append("ADD COLUMN frappe_company VARCHAR(140) NULL")
        if "commission_percent" not in org_cols:
            hr_org_alters.append("ADD COLUMN commission_percent DECIMAL(6,3) NULL")
        if "payment_gateway_mode" not in org_cols:
            hr_org_alters.append("ADD COLUMN payment_gateway_mode VARCHAR(16) NOT NULL DEFAULT 'platform'")
        if "school_stripe_secret" not in org_cols:
            hr_org_alters.append("ADD COLUMN school_stripe_secret VARCHAR(255) NULL")
        if "school_stripe_publishable" not in org_cols:
            hr_org_alters.append("ADD COLUMN school_stripe_publishable VARCHAR(255) NULL")
        if "school_paypal_client_id" not in org_cols:
            hr_org_alters.append("ADD COLUMN school_paypal_client_id VARCHAR(255) NULL")
        if "school_paypal_secret" not in org_cols:
            hr_org_alters.append("ADD COLUMN school_paypal_secret VARCHAR(255) NULL")
        if "hr_expiry_notified" not in org_cols:
            hr_org_alters.append("ADD COLUMN hr_expiry_notified VARCHAR(64) NULL")
        if "il_expiry_notified" not in org_cols:
            hr_org_alters.append("ADD COLUMN il_expiry_notified VARCHAR(64) NULL")
        if "teacher_pay_months_json" not in org_cols:
            hr_org_alters.append("ADD COLUMN teacher_pay_months_json TEXT NULL")
        if "parent_link_password_hash" not in org_cols:
            hr_org_alters.append("ADD COLUMN parent_link_password_hash VARCHAR(255) NULL")
        for clause in hr_org_alters:
            await conn.execute(text(f"ALTER TABLE organisations {clause}"))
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
        teach_alters: list[str] = []
        if "label_ar" not in teach_cols:
            teach_alters.append("ADD COLUMN label_ar VARCHAR(120) NULL")
        if "description" not in teach_cols:
            teach_alters.append("ADD COLUMN description TEXT NULL")
        if "description_ar" not in teach_cols:
            teach_alters.append("ADD COLUMN description_ar TEXT NULL")
        for clause in teach_alters:
            await conn.execute(text(f"ALTER TABLE teaching_catalog_options {clause}"))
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
        if "avatar_url" not in user_cols:
            user_alters.append("ADD COLUMN avatar_url VARCHAR(500) NULL")
        for clause in user_alters:
            await conn.execute(text(f"ALTER TABLE users {clause}"))

    fee_cols = await _existing_columns(conn, "fee_invoices")
    if fee_cols:
        fee_alters: list[str] = []
        if "discount_amount" not in fee_cols:
            fee_alters.append("ADD COLUMN discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0")
        if "refund_amount" not in fee_cols:
            fee_alters.append("ADD COLUMN refund_amount DECIMAL(10,2) NOT NULL DEFAULT 0")
        if "receipt_no" not in fee_cols:
            fee_alters.append("ADD COLUMN receipt_no VARCHAR(64) NULL")
        for clause in fee_alters:
            await conn.execute(text(f"ALTER TABLE fee_invoices {clause}"))

    # teacher_invites / parent_meetings / hr_finance tables via Base.metadata.create_all when missing

    live_cols = await _existing_columns(conn, "live_class_sessions")
    if live_cols:
        live_alters: list[str] = []
        if "tutor_profile_id" not in live_cols:
            live_alters.append("ADD COLUMN tutor_profile_id INT NULL")
        if "delivery_mode" not in live_cols:
            live_alters.append("ADD COLUMN delivery_mode VARCHAR(32) NOT NULL DEFAULT 'online'")
        if "recording_url" not in live_cols:
            live_alters.append("ADD COLUMN recording_url VARCHAR(500) NULL")
        if "offering_id" not in live_cols:
            live_alters.append("ADD COLUMN offering_id INT NULL")
        for clause in live_alters:
            await conn.execute(text(f"ALTER TABLE live_class_sessions {clause}"))
        if "tutor_profile_id" not in live_cols:
            await conn.execute(
                text("CREATE INDEX ix_live_class_sessions_tutor_profile_id ON live_class_sessions (tutor_profile_id)")
            )
        if "offering_id" not in live_cols:
            try:
                await conn.execute(
                    text("CREATE INDEX ix_live_class_sessions_offering_id ON live_class_sessions (offering_id)")
                )
            except Exception:
                pass
        # Allow tutor-only sessions without a school org
        try:
            await conn.execute(text("ALTER TABLE live_class_sessions MODIFY COLUMN organisation_id INT NULL"))
        except Exception:
            pass

    join_cols = await _existing_columns(conn, "live_class_joins")
    if join_cols and "access_via" not in join_cols:
        await conn.execute(text("ALTER TABLE live_class_joins ADD COLUMN access_via VARCHAR(32) NULL"))

    tutor_cols2 = await _existing_columns(conn, "tutor_profiles")
    if tutor_cols2:
        if "commission_percent" not in tutor_cols2:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN commission_percent DECIMAL(6,3) NULL"))
        if "max_free_demos" not in tutor_cols2:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN max_free_demos INT NULL"))
        if "classroom_password" not in tutor_cols2:
            await conn.execute(text("ALTER TABLE tutor_profiles ADD COLUMN classroom_password VARCHAR(64) NULL"))

    plat_cols = await _existing_columns(conn, "platform_hr_settings")
    if plat_cols and "max_free_demos_per_email" not in plat_cols:
        await conn.execute(
            text(
                "ALTER TABLE platform_hr_settings "
                "ADD COLUMN max_free_demos_per_email INT NOT NULL DEFAULT 2"
            )
        )
    if plat_cols:
        # Prefer 30% default for Live Classroom economics when still at legacy 0
        try:
            await conn.execute(
                text(
                    "UPDATE platform_hr_settings SET default_commission_percent = 30 "
                    "WHERE id = 1 AND default_commission_percent = 0"
                )
            )
        except Exception:
            pass

    booking_cols = await _existing_columns(conn, "tutor_bookings")
    if booking_cols:
        booking_alters: list[str] = []
        if "assessed_level" not in booking_cols:
            booking_alters.append("ADD COLUMN assessed_level VARCHAR(64) NULL")
        if "assessment_notes" not in booking_cols:
            booking_alters.append("ADD COLUMN assessment_notes TEXT NULL")
        for clause in booking_alters:
            await conn.execute(text(f"ALTER TABLE tutor_bookings {clause}"))

    assign_cols = await _existing_columns(conn, "tutor_assignments")
    if assign_cols:
        assign_wanted = {
            "status": "ADD COLUMN status VARCHAR(24) NOT NULL DEFAULT 'assigned'",
            "submission_text": "ADD COLUMN submission_text TEXT NULL",
            "submitted_at": "ADD COLUMN submitted_at DATETIME NULL",
            "submitted_by_user_id": "ADD COLUMN submitted_by_user_id INT NULL",
            "grade": "ADD COLUMN grade VARCHAR(64) NULL",
            "feedback": "ADD COLUMN feedback TEXT NULL",
            "reviewed_at": "ADD COLUMN reviewed_at DATETIME NULL",
        }
        for col, clause in assign_wanted.items():
            if col not in assign_cols:
                await conn.execute(text(f"ALTER TABLE tutor_assignments {clause}"))

    demo_cols = await _existing_columns(conn, "live_class_demo_redemptions")
    if not demo_cols:
        await conn.execute(
            text(
                """
                CREATE TABLE IF NOT EXISTS live_class_demo_redemptions (
                  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
                  email VARCHAR(255) NOT NULL,
                  tutor_profile_id INT NULL,
                  session_id INT NULL,
                  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                  INDEX ix_live_demo_email (email),
                  INDEX ix_live_demo_tutor (tutor_profile_id),
                  INDEX ix_live_demo_session (session_id)
                )
                """
            )
        )

    hw_cols = await _existing_columns(conn, "homework_assignments")
    if hw_cols and "study_lesson_id" not in hw_cols:
        await conn.execute(text("ALTER TABLE homework_assignments ADD COLUMN study_lesson_id INT NULL"))
        try:
            await conn.execute(
                text("CREATE INDEX ix_homework_assignments_study_lesson_id ON homework_assignments (study_lesson_id)")
            )
        except Exception:
            pass
    if hw_cols and "interactive_items_json" not in hw_cols:
        await conn.execute(text("ALTER TABLE homework_assignments ADD COLUMN interactive_items_json TEXT NULL"))
    if hw_cols and "attempt_limit" not in hw_cols:
        await conn.execute(text("ALTER TABLE homework_assignments ADD COLUMN attempt_limit INT NULL"))
    if hw_cols and "release_at" not in hw_cols:
        await conn.execute(text("ALTER TABLE homework_assignments ADD COLUMN release_at DATETIME NULL"))
    if hw_cols and "audience_json" not in hw_cols:
        await conn.execute(text("ALTER TABLE homework_assignments ADD COLUMN audience_json TEXT NULL"))
    if hw_cols and "attachments_json" not in hw_cols:
        await conn.execute(text("ALTER TABLE homework_assignments ADD COLUMN attachments_json TEXT NULL"))

    lesson_cols = await _existing_columns(conn, "study_lessons")
    if lesson_cols:
        for col, ddl in (
            ("description", "TEXT NULL"),
            ("proficiency", "VARCHAR(64) NULL"),
            ("difficulty", "VARCHAR(32) NULL"),
            ("estimated_minutes", "INT NULL"),
            ("tags_json", "TEXT NULL"),
            ("school_distributed", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("external_id", "VARCHAR(64) NULL"),
            ("external_revision", "INT NULL"),
            ("library_meta_json", "TEXT NULL"),
            ("linguistic_approved", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("educational_approved", "TINYINT(1) NOT NULL DEFAULT 0"),
        ):
            if col not in lesson_cols:
                await conn.execute(text(f"ALTER TABLE study_lessons ADD COLUMN {col} {ddl}"))
        # Unique index for external_id when present
        try:
            await conn.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_study_lessons_external_id "
                    "ON study_lessons (external_id)"
                )
            )
        except Exception:
            try:
                await conn.execute(text("CREATE UNIQUE INDEX uq_study_lessons_external_id ON study_lessons (external_id)"))
            except Exception:
                pass

    act_cols = await _existing_columns(conn, "study_activities")
    if act_cols:
        for col, ddl in (
            ("description", "TEXT NULL"),
            ("standalone_available", "TINYINT(1) NOT NULL DEFAULT 0"),
            ("depends_on_lesson", "TINYINT(1) NOT NULL DEFAULT 1"),
            ("estimated_minutes", "INT NULL"),
        ):
            if col not in act_cols:
                await conn.execute(text(f"ALTER TABLE study_activities ADD COLUMN {col} {ddl}"))

    cur_cols = await _existing_columns(conn, "study_school_curricula")
    if cur_cols:
        for col, ddl in (
            ("academic_year", "VARCHAR(32) NULL"),
            ("age_band", "VARCHAR(32) NULL"),
            ("class_group_id", "INT NULL"),
            ("weeks_json", "TEXT NULL"),
        ):
            if col not in cur_cols:
                await conn.execute(text(f"ALTER TABLE study_school_curricula ADD COLUMN {col} {ddl}"))

    asg_cols = await _existing_columns(conn, "study_assignments")
    if asg_cols:
        for col, ddl in (
            ("description", "TEXT NULL"),
            ("items_json", "TEXT NULL"),
            ("status", "VARCHAR(32) NOT NULL DEFAULT 'draft'"),
            ("release_at", "DATETIME NULL"),
            ("attempt_limit", "INT NULL"),
            ("audience_json", "TEXT NULL"),
        ):
            if col not in asg_cols:
                await conn.execute(text(f"ALTER TABLE study_assignments ADD COLUMN {col} {ddl}"))
        # lesson_id became nullable for composite homework
        try:
            await conn.execute(text("ALTER TABLE study_assignments MODIFY COLUMN lesson_id INT NULL"))
        except Exception:
            pass

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_item_progress (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              organisation_id INT NOT NULL,
              assignment_id INT NOT NULL,
              student_user_id INT NOT NULL,
              item_key VARCHAR(64) NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'not_started',
              score INT NULL,
              max_score INT NULL,
              attempts INT NOT NULL DEFAULT 0,
              result_json TEXT NULL,
              completed_at DATETIME NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_item_progress (assignment_id, student_user_id, item_key),
              INDEX ix_study_item_progress_org (organisation_id),
              INDEX ix_study_item_progress_asg (assignment_id),
              INDEX ix_study_item_progress_user (student_user_id)
            )
            """
        )
    )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_characters (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              character_uid VARCHAR(64) NOT NULL,
              name_ar VARCHAR(100) NOT NULL,
              age INT NOT NULL,
              description_ar TEXT NULL,
              personality_ar TEXT NULL,
              facial_features_ar TEXT NULL,
              hairstyle_ar TEXT NULL,
              clothing_ar TEXT NULL,
              colour_palette_json TEXT NULL,
              master_asset_id INT NULL,
              generation_prompt TEXT NULL,
              provider VARCHAR(64) NULL,
              model VARCHAR(120) NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'draft',
              version INT NOT NULL DEFAULT 1,
              seed INT NULL,
              total_generation_cost_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
              meta_json TEXT NULL,
              created_by_user_id INT NULL,
              approved_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_characters_uid (character_uid),
              INDEX ix_study_characters_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_educational_assets (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              asset_uid VARCHAR(64) NOT NULL,
              kind VARCHAR(32) NOT NULL DEFAULT 'icon',
              name_ar VARCHAR(200) NOT NULL,
              name_en VARCHAR(200) NULL,
              category VARCHAR(64) NOT NULL,
              subcategory VARCHAR(64) NULL,
              tags_json TEXT NULL,
              keywords_ar TEXT NULL,
              file_path VARCHAR(500) NOT NULL,
              public_url VARCHAR(500) NOT NULL,
              thumb_url VARCHAR(500) NULL,
              mime_type VARCHAR(120) NULL,
              file_hash VARCHAR(64) NOT NULL,
              source VARCHAR(64) NOT NULL DEFAULT 'upload',
              source_url VARCHAR(500) NULL,
              licence VARCHAR(64) NOT NULL DEFAULT 'unknown',
              copyright_notice TEXT NULL,
              character_id INT NULL,
              pose VARCHAR(64) NULL,
              expression VARCHAR(64) NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              usage_count INT NOT NULL DEFAULT 0,
              generation_cost_usd DECIMAL(12,6) NULL,
              meta_json TEXT NULL,
              created_by_user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_edu_assets_uid (asset_uid),
              UNIQUE KEY uq_study_edu_assets_hash (file_hash),
              INDEX ix_study_edu_assets_cat (category),
              INDEX ix_study_edu_assets_kind (kind),
              INDEX ix_study_edu_assets_status (status),
              INDEX ix_study_edu_assets_char (character_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_asset_usage (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              asset_id INT NOT NULL,
              character_id INT NULL,
              ref_type VARCHAR(64) NOT NULL,
              ref_id VARCHAR(64) NOT NULL,
              field_name VARCHAR(64) NOT NULL DEFAULT 'body',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_asset_usage (asset_id, ref_type, ref_id, field_name),
              INDEX ix_study_asset_usage_asset (asset_id),
              INDEX ix_study_asset_usage_char (character_id)
            )
            """
        )
    )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_activity_templates (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              template_uid VARCHAR(64) NOT NULL,
              title_ar VARCHAR(200) NOT NULL,
              category VARCHAR(120) NOT NULL DEFAULT 'الألعاب والمراجعة',
              description_ar TEXT NULL,
              age_bands_json TEXT NULL,
              engine VARCHAR(32) NOT NULL DEFAULT 'custom',
              activity_type VARCHAR(64) NOT NULL,
              data_schema_json TEXT NULL,
              config_fields_json TEXT NULL,
              media_json TEXT NULL,
              interaction_rules_json TEXT NULL,
              scoring_rules_json TEXT NULL,
              completion_rules_json TEXT NULL,
              feedback_rules_json TEXT NULL,
              example_payload_json TEXT NULL,
              preview_url VARCHAR(500) NULL,
              requirements_json TEXT NULL,
              grading VARCHAR(32) NOT NULL DEFAULT 'automatic',
              version INT NOT NULL DEFAULT 1,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              locale VARCHAR(16) NOT NULL DEFAULT 'ar',
              direction VARCHAR(8) NOT NULL DEFAULT 'rtl',
              meta_json TEXT NULL,
              created_by_user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_activity_templates_uid (template_uid),
              INDEX ix_study_activity_templates_type (activity_type),
              INDEX ix_study_activity_templates_status (status),
              INDEX ix_study_activity_templates_cat (category)
            )
            """
        )
    )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_visual_teaching_templates (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              template_uid VARCHAR(64) NOT NULL,
              title_ar VARCHAR(200) NOT NULL,
              category VARCHAR(120) NOT NULL DEFAULT 'النحو',
              description_ar TEXT NULL,
              layout VARCHAR(64) NOT NULL DEFAULT 'rtl_stacked_cards',
              required_fields_json TEXT NULL,
              schema_json TEXT NULL,
              config_fields_json TEXT NULL,
              example_payload_json TEXT NULL,
              version INT NOT NULL DEFAULT 1,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              locale VARCHAR(16) NOT NULL DEFAULT 'ar',
              direction VARCHAR(8) NOT NULL DEFAULT 'rtl',
              meta_json TEXT NULL,
              created_by_user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_visual_templates_uid (template_uid),
              INDEX ix_study_visual_templates_status (status),
              INDEX ix_study_visual_templates_cat (category)
            )
            """
        )
    )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_audio_clips (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              audio_uid VARCHAR(64) NOT NULL,
              title_ar VARCHAR(300) NOT NULL,
              text_raw TEXT NOT NULL,
              text_vocalised TEXT NOT NULL,
              reuse_key VARCHAR(64) NOT NULL,
              category VARCHAR(64) NOT NULL DEFAULT 'القراءة',
              purpose VARCHAR(64) NULL,
              language VARCHAR(16) NOT NULL DEFAULT 'ar',
              provider VARCHAR(64) NOT NULL DEFAULT 'upload',
              model VARCHAR(120) NULL,
              voice_id VARCHAR(120) NULL,
              settings_json TEXT NULL,
              file_path VARCHAR(500) NOT NULL,
              public_url VARCHAR(500) NOT NULL,
              mime_type VARCHAR(120) NULL,
              duration_ms INT NULL,
              generation_cost_usd DECIMAL(12,6) NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'pending',
              evaluation_json TEXT NULL,
              reviewer_notes TEXT NULL,
              approved_categories_json TEXT NULL,
              version INT NOT NULL DEFAULT 1,
              usage_count INT NOT NULL DEFAULT 0,
              replaces_audio_id INT NULL,
              meta_json TEXT NULL,
              created_by_user_id INT NULL,
              approved_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_audio_uid (audio_uid),
              INDEX ix_study_audio_reuse (reuse_key),
              INDEX ix_study_audio_cat (category),
              INDEX ix_study_audio_status (status),
              INDEX ix_study_audio_provider (provider)
            )
            """
        )
    )

    # Pronunciation dictionary fields on audio clips (display vs TTS input)
    for _col, ddl in (
        ("display_text", "ALTER TABLE study_audio_clips ADD COLUMN display_text TEXT NULL"),
        ("tts_input", "ALTER TABLE study_audio_clips ADD COLUMN tts_input TEXT NULL"),
        ("pronunciation_type", "ALTER TABLE study_audio_clips ADD COLUMN pronunciation_type VARCHAR(64) NULL"),
        (
            "pronunciation_context",
            "ALTER TABLE study_audio_clips ADD COLUMN pronunciation_context VARCHAR(32) NULL",
        ),
        ("word_timings_json", "ALTER TABLE study_audio_clips ADD COLUMN word_timings_json TEXT NULL"),
        (
            "alignment_status",
            "ALTER TABLE study_audio_clips ADD COLUMN alignment_status VARCHAR(32) NULL DEFAULT 'none'",
        ),
    ):
        try:
            await conn.execute(text(ddl))
        except Exception:
            pass

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_vocabulary_entries (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              vocab_uid VARCHAR(64) NOT NULL,
              word VARCHAR(200) NOT NULL,
              word_vocalised VARCHAR(200) NULL,
              meaning_ar TEXT NULL,
              example_sentence TEXT NULL,
              category VARCHAR(120) NOT NULL DEFAULT 'المفردات',
              root VARCHAR(64) NULL,
              singular VARCHAR(200) NULL,
              plural VARCHAR(200) NULL,
              synonyms_json TEXT NULL,
              antonyms_json TEXT NULL,
              syllables_json TEXT NULL,
              difficulty VARCHAR(32) NULL,
              age_band VARCHAR(32) NULL,
              image_asset_id INT NULL,
              audio_asset_id INT NULL,
              sense_key VARCHAR(120) NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'draft',
              usage_count INT NOT NULL DEFAULT 0,
              meta_json TEXT NULL,
              created_by_user_id INT NULL,
              approved_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_study_vocab_uid (vocab_uid),
              INDEX ix_study_vocab_word (word),
              INDEX ix_study_vocab_cat (category),
              INDEX ix_study_vocab_status (status),
              INDEX ix_study_vocab_age (age_band),
              INDEX ix_study_vocab_sense (sense_key)
            )
            """
        )
    )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS study_content_issues (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              lesson_id INT NULL,
              external_id VARCHAR(64) NULL,
              page_ref VARCHAR(120) NULL,
              issue_code VARCHAR(64) NOT NULL,
              severity VARCHAR(16) NOT NULL DEFAULT 'medium',
              message TEXT NOT NULL,
              field_name VARCHAR(120) NULL,
              original_text TEXT NULL,
              suggested_text TEXT NULL,
              review_status VARCHAR(32) NOT NULL DEFAULT 'open',
              advisory TINYINT(1) NOT NULL DEFAULT 0,
              category_id VARCHAR(64) NULL,
              revision_json TEXT NULL,
              reviewer_user_id INT NULL,
              reviewer_note TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX ix_study_ci_lesson (lesson_id),
              INDEX ix_study_ci_ext (external_id),
              INDEX ix_study_ci_code (issue_code),
              INDEX ix_study_ci_sev (severity),
              INDEX ix_study_ci_status (review_status),
              INDEX ix_study_ci_cat (category_id)
            )
            """
        )
    )

    await ensure_seo_columns(conn)
    await ensure_blog_tables(conn)
    await ensure_self_study_tables(conn)
    await ensure_quran_tables(conn)
    await ensure_safeguarding_tables(conn)


async def ensure_seo_columns(conn: AsyncConnection) -> None:
    """SEO settings extensions + indexing history tables."""
    seo_cols = await _existing_columns(conn, "seo_settings")
    if seo_cols:
        for col, clause in (
            ("locales_json", "ADD COLUMN locales_json TEXT NULL"),
            ("default_og_image", "ADD COLUMN default_og_image VARCHAR(500) NULL"),
            ("integrations_json", "ADD COLUMN integrations_json TEXT NULL"),
            ("schedule_json", "ADD COLUMN schedule_json TEXT NULL"),
        ):
            if col not in seo_cols:
                await conn.execute(text(f"ALTER TABLE seo_settings {clause}"))

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS seo_indexnow_submissions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              event VARCHAR(64) NOT NULL DEFAULT 'manual',
              url_count INT NOT NULL DEFAULT 0,
              ok TINYINT(1) NOT NULL DEFAULT 0,
              detail VARCHAR(500) NULL,
              urls_json TEXT NULL,
              results_json TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
    )
    idx_cols = await _existing_columns(conn, "seo_indexnow_submissions")
    if "trigger" in idx_cols and "event" not in idx_cols:
        await conn.execute(
            text(
                "ALTER TABLE seo_indexnow_submissions CHANGE `trigger` event VARCHAR(64) NOT NULL DEFAULT 'manual'"
            )
        )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS seo_api_usage (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              provider VARCHAR(64) NOT NULL,
              action VARCHAR(128) NOT NULL DEFAULT 'call',
              ok TINYINT(1) NOT NULL DEFAULT 1,
              units INT NOT NULL DEFAULT 1,
              cost_micros INT NOT NULL DEFAULT 0,
              detail VARCHAR(500) NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_seo_api_usage_provider (provider),
              INDEX ix_seo_api_usage_created (created_at)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS seo_url_status (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              url VARCHAR(1000) NOT NULL,
              locale VARCHAR(8) NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'unknown',
              source VARCHAR(64) NOT NULL DEFAULT 'internal',
              last_checked_at DATETIME NULL,
              evidence_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX ix_seo_url_status_url (url(191)),
              INDEX ix_seo_url_status_locale (locale),
              INDEX ix_seo_url_status_status (status)
            )
            """
        )
    )
    try:
        await conn.execute(text("CREATE INDEX ix_seo_url_status_url ON seo_url_status (url(191))"))
    except Exception:
        pass


async def ensure_blog_tables(conn: AsyncConnection) -> None:
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS blog_posts (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              locale VARCHAR(8) NOT NULL DEFAULT 'en',
              slug VARCHAR(200) NOT NULL,
              title VARCHAR(300) NOT NULL,
              excerpt VARCHAR(500) NULL,
              body_html TEXT NOT NULL,
              cover_image_url VARCHAR(500) NULL,
              cover_image_alt VARCHAR(300) NULL,
              seo_title VARCHAR(200) NULL,
              seo_description VARCHAR(500) NULL,
              author_name VARCHAR(120) NULL,
              is_published TINYINT(1) NOT NULL DEFAULT 0,
              published_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_blog_posts_locale_slug (locale, slug),
              INDEX ix_blog_posts_locale (locale),
              INDEX ix_blog_posts_slug (slug),
              INDEX ix_blog_posts_published (is_published)
            )
            """
        )
    )
    blog_cols = await _existing_columns(conn, "blog_posts")
    if blog_cols and "cover_image_alt" not in blog_cols:
        await conn.execute(text("ALTER TABLE blog_posts ADD COLUMN cover_image_alt VARCHAR(300) NULL"))


async def ensure_self_study_tables(conn: AsyncConnection) -> None:
    """Create Self Study tables if missing (create_all also covers these via ORM)."""
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_learners (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              display_name VARCHAR(200) NOT NULL,
              learner_kind VARCHAR(16) NOT NULL DEFAULT 'child',
              date_of_birth DATE NULL,
              age_years INT NULL,
              age_band VARCHAR(16) NULL,
              country_code VARCHAR(2) NULL,
              preferred_language VARCHAR(8) NOT NULL DEFAULT 'ar',
              profile_json TEXT NULL,
              parental_consent_at DATETIME NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_learner_user (user_id),
              INDEX ix_ss_learners_user_id (user_id),
              INDEX ix_ss_learners_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_parent_links (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              parent_user_id INT NOT NULL,
              learner_id INT NOT NULL,
              relationship_label VARCHAR(64) NULL,
              can_manage_subscription TINYINT(1) NOT NULL DEFAULT 1,
              can_edit_schedule TINYINT(1) NOT NULL DEFAULT 1,
              can_view_progress TINYINT(1) NOT NULL DEFAULT 1,
              can_confirm_memorisation TINYINT(1) NOT NULL DEFAULT 1,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_parent_learner (parent_user_id, learner_id),
              INDEX ix_ss_parent_links_parent (parent_user_id),
              INDEX ix_ss_parent_links_learner (learner_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_plans (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              code VARCHAR(64) NOT NULL,
              name_en VARCHAR(120) NOT NULL,
              name_ar VARCHAR(120) NOT NULL,
              description_en TEXT NULL,
              description_ar TEXT NULL,
              product_scope VARCHAR(32) NOT NULL,
              price_amount DECIMAL(10,2) NOT NULL DEFAULT 0.00,
              currency VARCHAR(8) NOT NULL DEFAULT 'gbp',
              billing_period VARCHAR(16) NOT NULL DEFAULT 'yearly',
              includes_arabic TINYINT(1) NOT NULL DEFAULT 0,
              includes_quran TINYINT(1) NOT NULL DEFAULT 0,
              free_content_json TEXT NULL,
              is_active TINYINT(1) NOT NULL DEFAULT 0,
              sort_order INT NOT NULL DEFAULT 0,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_plan_code (code),
              INDEX ix_ss_plans_code (code)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_family_discount_rules (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              min_children INT NOT NULL,
              max_children INT NULL,
              discount_percent DECIMAL(6,3) NOT NULL DEFAULT 0.000,
              is_active TINYINT(1) NOT NULL DEFAULT 0,
              label_en VARCHAR(120) NULL,
              label_ar VARCHAR(120) NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_subscriptions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              learner_id INT NOT NULL,
              plan_id INT NOT NULL,
              product_scope VARCHAR(32) NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'pending',
              starts_on DATE NULL,
              renews_on DATE NULL,
              family_group_id VARCHAR(64) NULL,
              list_price_amount DECIMAL(10,2) NULL,
              discount_percent DECIMAL(6,3) NULL,
              discount_amount DECIMAL(10,2) NULL,
              final_amount DECIMAL(10,2) NULL,
              currency VARCHAR(8) NOT NULL DEFAULT 'gbp',
              payment_provider VARCHAR(32) NULL,
              payment_ref VARCHAR(255) NULL,
              paid_at DATETIME NULL,
              cancelled_at DATETIME NULL,
              meta_json TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX ix_ss_subs_learner (learner_id),
              INDEX ix_ss_subs_plan (plan_id),
              INDEX ix_ss_subs_family (family_group_id),
              INDEX ix_ss_subs_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_placement_banks (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              bank_id VARCHAR(120) NOT NULL,
              schema_version VARCHAR(32) NOT NULL DEFAULT '1.0.0',
              language VARCHAR(8) NOT NULL DEFAULT 'ar',
              subject VARCHAR(32) NOT NULL DEFAULT 'arabic',
              status VARCHAR(32) NOT NULL DEFAULT 'draft',
              educational_approved TINYINT(1) NOT NULL DEFAULT 0,
              calibration_status VARCHAR(32) NOT NULL DEFAULT 'requires_calibration',
              source_path VARCHAR(500) NULL,
              notes_json TEXT NULL,
              policy_json TEXT NULL,
              counts_json TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_bank_id (bank_id),
              INDEX ix_ss_banks_bank_id (bank_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_placement_questions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              bank_id VARCHAR(120) NOT NULL,
              question_id VARCHAR(64) NOT NULL,
              age_band VARCHAR(16) NOT NULL,
              skill VARCHAR(64) NOT NULL,
              difficulty INT NOT NULL DEFAULT 1,
              question_type VARCHAR(64) NOT NULL,
              status VARCHAR(64) NOT NULL DEFAULT 'draft_review_required',
              audio_approved TINYINT(1) NOT NULL DEFAULT 0,
              current_version INT NOT NULL DEFAULT 1,
              prompt_ar TEXT NOT NULL,
              options_json TEXT NOT NULL,
              correct_option_id VARCHAR(32) NOT NULL,
              explanation_ar TEXT NULL,
              media_json TEXT NULL,
              scoring_json TEXT NULL,
              content_hash VARCHAR(64) NOT NULL,
              usage_count INT NOT NULL DEFAULT 0,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_placement_qid (bank_id, question_id),
              INDEX ix_ss_pq_bank (bank_id),
              INDEX ix_ss_pq_qid (question_id),
              INDEX ix_ss_pq_age (age_band),
              INDEX ix_ss_pq_skill (skill),
              INDEX ix_ss_pq_status (status),
              INDEX ix_ss_pq_hash (content_hash)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_placement_question_versions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              bank_id VARCHAR(120) NOT NULL,
              question_id VARCHAR(64) NOT NULL,
              version INT NOT NULL,
              payload_json TEXT NOT NULL,
              content_hash VARCHAR(64) NOT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_placement_qver (bank_id, question_id, version),
              INDEX ix_ss_pqv_bank (bank_id),
              INDEX ix_ss_pqv_qid (question_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_placement_sessions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              session_token VARCHAR(64) NOT NULL,
              claim_token VARCHAR(64) NOT NULL,
              reference_code VARCHAR(16) NULL,
              subject VARCHAR(32) NOT NULL DEFAULT 'arabic',
              status VARCHAR(32) NOT NULL DEFAULT 'questionnaire',
              ip_hash VARCHAR(64) NULL,
              user_agent_hash VARCHAR(64) NULL,
              expires_at DATETIME NOT NULL,
              questionnaire_json TEXT NULL,
              questionnaire_step VARCHAR(64) NULL,
              selected_question_ids_json TEXT NULL,
              answers_json TEXT NULL,
              engine_state_json TEXT NULL,
              result_json TEXT NULL,
              coverage_gaps_json TEXT NULL,
              claimed_by_user_id INT NULL,
              claimed_learner_id INT NULL,
              claimed_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_sess_token (session_token),
              UNIQUE KEY uq_ss_claim_token (claim_token),
              UNIQUE KEY uq_ss_reference_code (reference_code),
              INDEX ix_ss_sess_token (session_token),
              INDEX ix_ss_sess_claim (claim_token),
              INDEX ix_ss_sess_ref (reference_code),
              INDEX ix_ss_sess_ip (ip_hash),
              INDEX ix_ss_sess_exp (expires_at),
              INDEX ix_ss_sess_claimed_user (claimed_by_user_id),
              INDEX ix_ss_sess_claimed_learner (claimed_learner_id)
            )
            """
        )
    )
    try:
        await conn.execute(
            text("ALTER TABLE self_study_placement_sessions ADD COLUMN reference_code VARCHAR(16) NULL")
        )
    except Exception:
        pass
    try:
        await conn.execute(
            text(
                "ALTER TABLE self_study_placement_sessions ADD UNIQUE KEY uq_ss_reference_code (reference_code)"
            )
        )
    except Exception:
        pass
    try:
        await conn.execute(
            text("ALTER TABLE self_study_placement_sessions ADD COLUMN user_id INT NULL, ADD INDEX ix_ss_placement_user (user_id)")
        )
    except Exception:
        pass
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_assessment_followups (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              email VARCHAR(255) NOT NULL,
              session_id INT NULL,
              reference_code VARCHAR(16) NULL,
              subject VARCHAR(32) NOT NULL DEFAULT 'arabic',
              lang VARCHAR(8) NOT NULL DEFAULT 'en',
              source VARCHAR(32) NOT NULL DEFAULT 'email_report',
              status VARCHAR(32) NOT NULL DEFAULT 'new',
              report_sent_at DATETIME NULL,
              notes_json TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_followup_email_session (email, session_id),
              INDEX ix_ss_followup_email (email),
              INDEX ix_ss_followup_ref (reference_code),
              INDEX ix_ss_followup_status (status),
              INDEX ix_ss_followup_session (session_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_notification_preferences (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
              email_enabled TINYINT(1) NOT NULL DEFAULT 1,
              push_enabled TINYINT(1) NOT NULL DEFAULT 1,
              kinds_json TEXT NULL,
              quiet_hours_start VARCHAR(8) NULL,
              quiet_hours_end VARCHAR(8) NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_notif_pref_user (user_id),
              INDEX ix_ss_notif_pref_user (user_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_analytics_events (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              event_name VARCHAR(64) NOT NULL,
              actor_user_id INT NULL,
              learner_id INT NULL,
              session_token_hash VARCHAR(64) NULL,
              props_json TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_ss_analytics_event (event_name),
              INDEX ix_ss_analytics_actor (actor_user_id),
              INDEX ix_ss_analytics_learner (learner_id),
              INDEX ix_ss_analytics_session (session_token_hash),
              INDEX ix_ss_analytics_created (created_at)
            )
            """
        )
    )
    # Phase 1+ educational engine tables (D2/D5)
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_objective_evidence (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              learner_id INT NOT NULL,
              objective_id VARCHAR(64) NOT NULL,
              skill_id VARCHAR(120) NULL,
              correct INT NOT NULL DEFAULT 0,
              total INT NOT NULL DEFAULT 0,
              occasions INT NOT NULL DEFAULT 0,
              status VARCHAR(32) NOT NULL DEFAULT 'developing',
              provenance VARCHAR(64) NOT NULL DEFAULT 'activity',
              last_result_json TEXT NULL,
              graph_version VARCHAR(64) NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_obj_evidence_learner_obj (learner_id, objective_id),
              INDEX ix_ss_obj_evidence_learner (learner_id),
              INDEX ix_ss_obj_evidence_objective (objective_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_quran_learner_links (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              learner_id INT NOT NULL,
              quran_programme_id INT NOT NULL,
              user_id INT NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              unverified_priors_json TEXT NULL,
              readiness_pathway VARCHAR(64) NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_quran_link_learner (learner_id),
              INDEX ix_ss_quran_link_programme (quran_programme_id),
              INDEX ix_ss_quran_link_user (user_id)
            )
            """
        )
    )
    ss_q_cols = await _existing_columns(conn, "self_study_quran_learner_links")
    ss_q_alters: list[str] = []
    if "unverified_priors_json" not in ss_q_cols:
        ss_q_alters.append("ADD COLUMN unverified_priors_json TEXT NULL")
    if "readiness_pathway" not in ss_q_cols:
        ss_q_alters.append("ADD COLUMN readiness_pathway VARCHAR(64) NULL")
    if ss_q_alters:
        await conn.execute(
            text(f"ALTER TABLE self_study_quran_learner_links {', '.join(ss_q_alters)}")
        )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_framework_versions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              product VARCHAR(32) NOT NULL,
              version VARCHAR(64) NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'draft',
              payload_json TEXT NOT NULL,
              notes TEXT NULL,
              published_by_user_id INT NULL,
              published_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_ss_framework_product (product)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_quran_evidence (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              learner_id INT NOT NULL,
              quran_programme_id INT NOT NULL,
              verse_key VARCHAR(16) NOT NULL,
              chapter_number INT NOT NULL,
              verse_number INT NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'learning',
              provenance VARCHAR(64) NOT NULL DEFAULT 'ss_activity',
              verified TINYINT(1) NOT NULL DEFAULT 0,
              occasions INT NOT NULL DEFAULT 0,
              last_result VARCHAR(64) NULL,
              last_result_json TEXT NULL,
              due_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_ss_quran_evidence_learner_verse (learner_id, verse_key),
              INDEX ix_ss_quran_ev_learner (learner_id),
              INDEX ix_ss_quran_ev_programme (quran_programme_id),
              INDEX ix_ss_quran_ev_verse (verse_key),
              INDEX ix_ss_quran_ev_status (status)
            )
            """
        )
    )


async def ensure_quran_tables(conn: AsyncConnection) -> None:
    """Quran module tables (Phase 1 diagnostics + Phase 2 library materialisation)."""
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_sync_state (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              environment VARCHAR(32) NOT NULL DEFAULT 'production',
              resources_filter VARCHAR(512) NOT NULL DEFAULT '',
              sync_token TEXT NULL,
              last_bootstrap_at DATETIME NULL,
              last_sync_at DATETIME NULL,
              last_sync_status VARCHAR(32) NOT NULL DEFAULT 'never',
              last_error TEXT NULL,
              next_scheduled_at DATETIME NULL,
              meta_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_diagnostic_runs (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              environment VARCHAR(32) NOT NULL DEFAULT 'production',
              triggered_by_user_id INT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'running',
              overall_ok TINYINT(1) NOT NULL DEFAULT 0,
              started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              finished_at DATETIME NULL,
              summary_json TEXT NULL,
              INDEX ix_quran_diag_runs_started (started_at)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_diagnostic_results (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              run_id INT NOT NULL,
              test_key VARCHAR(64) NOT NULL,
              test_label VARCHAR(120) NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'not_tested',
              http_status INT NULL,
              duration_ms INT NULL,
              detail TEXT NULL,
              executed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_diag_run_test (run_id, test_key),
              INDEX ix_quran_diag_results_run (run_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_reciters (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              provider_reciter_id INT NOT NULL,
              person_reciter_id INT NULL,
              name_en VARCHAR(200) NOT NULL DEFAULT '',
              name_ar VARCHAR(200) NULL,
              style VARCHAR(120) NULL,
              qirat VARCHAR(120) NULL,
              beta TINYINT(1) NOT NULL DEFAULT 0,
              environment VARCHAR(32) NOT NULL DEFAULT 'production',
              enabled_listening TINYINT(1) NOT NULL DEFAULT 0,
              enabled_sync_memorisation TINYINT(1) NOT NULL DEFAULT 0,
              is_default TINYINT(1) NOT NULL DEFAULT 0,
              priority_candidate TINYINT(1) NOT NULL DEFAULT 0,
              last_verified_at DATETIME NULL,
              meta_json TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_reciter_env (provider_reciter_id, environment),
              INDEX ix_quran_reciters_provider (provider_reciter_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_reciter_coverage (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              reciter_id INT NOT NULL,
              surahs_available INT NOT NULL DEFAULT 0,
              surahs_with_audio INT NOT NULL DEFAULT 0,
              verses_with_timing INT NOT NULL DEFAULT 0,
              verses_with_complete_word_timing INT NOT NULL DEFAULT 0,
              verses_expected INT NOT NULL DEFAULT 0,
              timing_coverage_pct DOUBLE NOT NULL DEFAULT 0,
              word_timing_complete_all_114 TINYINT(1) NOT NULL DEFAULT 0,
              audio_available TINYINT(1) NOT NULL DEFAULT 0,
              last_audit_at DATETIME NULL,
              last_audit_status VARCHAR(32) NOT NULL DEFAULT 'never',
              detail_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_reciter_coverage (reciter_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_jobs (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              job_type VARCHAR(64) NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'queued',
              progress_pct INT NOT NULL DEFAULT 0,
              progress_message VARCHAR(500) NULL,
              payload_json TEXT NULL,
              result_json TEXT NULL,
              error_message TEXT NULL,
              created_by_user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              started_at DATETIME NULL,
              finished_at DATETIME NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX ix_quran_jobs_type (job_type),
              INDEX ix_quran_jobs_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_chapters (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              environment VARCHAR(32) NOT NULL DEFAULT 'production',
              provider_id INT NOT NULL,
              chapter_number INT NOT NULL,
              name_arabic VARCHAR(200) NOT NULL DEFAULT '',
              name_simple VARCHAR(200) NOT NULL DEFAULT '',
              name_complex VARCHAR(200) NULL,
              revelation_place VARCHAR(64) NULL,
              verses_count INT NOT NULL DEFAULT 0,
              bismillah_pre TINYINT(1) NOT NULL DEFAULT 1,
              meta_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_chapter_env (environment, provider_id),
              INDEX ix_quran_chapters_env (environment),
              INDEX ix_quran_chapters_num (chapter_number)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_verses (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              environment VARCHAR(32) NOT NULL DEFAULT 'production',
              provider_id INT NOT NULL,
              chapter_number INT NOT NULL,
              verse_number INT NOT NULL,
              verse_index INT NULL,
              verse_key VARCHAR(16) NOT NULL,
              text_uthmani TEXT NOT NULL,
              meta_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_verse_env (environment, provider_id),
              INDEX ix_quran_verses_env (environment),
              INDEX ix_quran_verses_chapter (chapter_number),
              INDEX ix_quran_verses_key (verse_key)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_assignments (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              organisation_id INT NOT NULL,
              class_group_id INT NOT NULL,
              title VARCHAR(200) NOT NULL,
              instructions TEXT NULL,
              chapter_number INT NOT NULL,
              ayah_from INT NOT NULL,
              ayah_to INT NOT NULL,
              reciter_id INT NULL,
              mode VARCHAR(32) NOT NULL DEFAULT 'listening',
              status VARCHAR(32) NOT NULL DEFAULT 'Draft',
              due_on DATE NULL,
              audience_json TEXT NULL,
              created_by_user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX ix_quran_assignments_org (organisation_id),
              INDEX ix_quran_assignments_class (class_group_id),
              INDEX ix_quran_assignments_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_words (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              environment VARCHAR(32) NOT NULL DEFAULT 'production',
              provider_id INT NOT NULL,
              verse_provider_id INT NOT NULL,
              chapter_number INT NOT NULL,
              verse_key VARCHAR(16) NOT NULL,
              position INT NOT NULL,
              location VARCHAR(32) NULL,
              char_type_name VARCHAR(32) NULL,
              text_uthmani TEXT NOT NULL,
              text_imlaei TEXT NULL,
              text_indopak_nastaleeq TEXT NULL,
              meta_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_word_env (environment, provider_id),
              INDEX ix_quran_words_env (environment),
              INDEX ix_quran_words_verse (verse_provider_id),
              INDEX ix_quran_words_chapter (chapter_number),
              INDEX ix_quran_words_key (verse_key)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_memorisation_sessions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              organisation_id INT NOT NULL,
              assignment_id INT NOT NULL,
              student_id INT NOT NULL,
              current_step VARCHAR(32) NOT NULL DEFAULT 'revision',
              status VARCHAR(32) NOT NULL DEFAULT 'in_progress',
              hide_text TINYINT(1) NOT NULL DEFAULT 0,
              started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              submitted_at DATETIME NULL,
              next_revision_at DATETIME NULL,
              meta_json TEXT NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_session_assignment_student (assignment_id, student_id),
              INDEX ix_quran_sessions_org (organisation_id),
              INDEX ix_quran_sessions_assignment (assignment_id),
              INDEX ix_quran_sessions_student (student_id),
              INDEX ix_quran_sessions_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_recordings (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              organisation_id INT NOT NULL,
              assignment_id INT NOT NULL,
              session_id INT NOT NULL,
              student_id INT NOT NULL,
              storage_relpath VARCHAR(500) NOT NULL,
              original_filename VARCHAR(200) NULL,
              mime_type VARCHAR(120) NOT NULL DEFAULT 'audio/webm',
              byte_size INT NOT NULL DEFAULT 0,
              duration_ms INT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'draft',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              submitted_at DATETIME NULL,
              INDEX ix_quran_recordings_org (organisation_id),
              INDEX ix_quran_recordings_assignment (assignment_id),
              INDEX ix_quran_recordings_session (session_id),
              INDEX ix_quran_recordings_student (student_id),
              INDEX ix_quran_recordings_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_assessments (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              organisation_id INT NOT NULL,
              assignment_id INT NOT NULL,
              session_id INT NOT NULL,
              student_id INT NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'pending',
              feedback TEXT NULL,
              categories_json TEXT NULL,
              ayah_notes_json TEXT NULL,
              assessed_by_user_id INT NULL,
              assessed_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_assessment_session (session_id),
              INDEX ix_quran_assessments_org (organisation_id),
              INDEX ix_quran_assessments_assignment (assignment_id),
              INDEX ix_quran_assessments_student (student_id),
              INDEX ix_quran_assessments_status (status)
            )
            """
        )
    )
    # Phase 5 — personal programmes + SRS
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_programmes (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              student_id INT NULL,
              organisation_id INT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'active',
              level VARCHAR(32) NOT NULL DEFAULT 'beginner',
              goal_kind VARCHAR(32) NOT NULL DEFAULT 'surah',
              goal_chapter INT NULL,
              goal_juz INT NULL,
              days_json TEXT NOT NULL,
              session_minutes INT NOT NULL DEFAULT 15,
              reminder_time VARCHAR(8) NULL,
              reciter_id INT NULL,
              target_ayahs INT NOT NULL DEFAULT 5,
              new_limit INT NOT NULL DEFAULT 5,
              paused_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              INDEX ix_quran_programmes_user (user_id),
              INDEX ix_quran_programmes_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_programme_priors (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              programme_id INT NOT NULL,
              chapter_number INT NOT NULL,
              ayah_from INT NOT NULL,
              ayah_to INT NOT NULL,
              INDEX ix_quran_programme_priors_programme (programme_id)
            )
            """
        )
    )
    try:
        await conn.execute(
            text("ALTER TABLE quran_programmes ADD COLUMN starts_on DATE NULL, ADD COLUMN reads_independently TINYINT(1) NULL")
        )
    except Exception:
        pass
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_ayah_mastery (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              verse_key VARCHAR(16) NOT NULL,
              chapter_number INT NOT NULL,
              verse_number INT NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'new',
              interval_days INT NOT NULL DEFAULT 0,
              streak INT NOT NULL DEFAULT 0,
              due_at DATETIME NULL,
              last_result VARCHAR(32) NULL,
              source VARCHAR(32) NOT NULL DEFAULT 'personal',
              last_session_id INT NULL,
              last_assessed_at DATETIME NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_mastery_user_verse (user_id, verse_key),
              INDEX ix_quran_mastery_user (user_id),
              INDEX ix_quran_mastery_due (due_at),
              INDEX ix_quran_mastery_status (status),
              INDEX ix_quran_mastery_chapter (chapter_number)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_revision_events (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              verse_key VARCHAR(16) NOT NULL,
              result VARCHAR(32) NOT NULL,
              interval_before INT NOT NULL DEFAULT 0,
              interval_after INT NOT NULL DEFAULT 0,
              due_before DATETIME NULL,
              due_after DATETIME NULL,
              session_id INT NULL,
              assessment_id INT NULL,
              kind VARCHAR(16) NOT NULL DEFAULT 'self',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_quran_rev_events_user (user_id),
              INDEX ix_quran_rev_events_verse (verse_key)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_personal_sessions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              programme_id INT NOT NULL,
              scheduled_on DATE NOT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'pending',
              current_step VARCHAR(32) NOT NULL DEFAULT 'revision',
              hide_text TINYINT(1) NOT NULL DEFAULT 0,
              payload_json TEXT NULL,
              self_assessment VARCHAR(32) NULL,
              submitted_at DATETIME NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_quran_personal_session_day (programme_id, scheduled_on),
              INDEX ix_quran_personal_sessions_user (user_id),
              INDEX ix_quran_personal_sessions_status (status)
            )
            """
        )
    )
    # Relax school recording columns for personal sessions
    for clause in (
        "MODIFY organisation_id INT NULL",
        "MODIFY assignment_id INT NULL",
        "MODIFY session_id INT NULL",
        "MODIFY student_id INT NULL",
        "ADD COLUMN personal_session_id INT NULL",
        "ADD COLUMN user_id INT NULL",
    ):
        try:
            await conn.execute(text(f"ALTER TABLE quran_recordings {clause}"))
        except Exception:
            pass
    try:
        await conn.execute(text("CREATE INDEX ix_quran_recordings_personal ON quran_recordings (personal_session_id)"))
    except Exception:
        pass
    try:
        await conn.execute(text("CREATE INDEX ix_quran_recordings_user ON quran_recordings (user_id)"))
    except Exception:
        pass


async def ensure_engagement_kb_columns(conn: AsyncConnection) -> None:
    """Phase A AI advisor: richer KB fields + unanswered questions queue."""
    cols = await _existing_columns(conn, "engagement_kb_articles")
    if cols:
        alters: list[str] = []
        if "questions_json" not in cols:
            alters.append("ADD COLUMN questions_json TEXT NULL")
        if "target_audience" not in cols:
            alters.append("ADD COLUMN target_audience VARCHAR(160) NULL")
        if "keywords" not in cols:
            alters.append("ADD COLUMN keywords VARCHAR(500) NULL")
        if "related_services" not in cols:
            alters.append("ADD COLUMN related_services VARCHAR(500) NULL")
        if "urls_json" not in cols:
            alters.append("ADD COLUMN urls_json TEXT NULL")
        if "source_reference" not in cols:
            alters.append("ADD COLUMN source_reference VARCHAR(500) NULL")
        if "status" not in cols:
            alters.append("ADD COLUMN status VARCHAR(16) NOT NULL DEFAULT 'draft'")
        if "priority" not in cols:
            alters.append("ADD COLUMN priority INT NOT NULL DEFAULT 50")
        for clause in alters:
            await conn.execute(text(f"ALTER TABLE engagement_kb_articles {clause}"))
        # Promote legacy approved+enabled rows to published
        await conn.execute(
            text(
                """
                UPDATE engagement_kb_articles
                SET status = 'published'
                WHERE approved = 1 AND enabled = 1 AND (status IS NULL OR status = '' OR status = 'draft')
                """
            )
        )

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS engagement_unanswered_questions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              question TEXT NOT NULL,
              language VARCHAR(8) NULL,
              channel VARCHAR(32) NULL,
              session_id INT NULL,
              status VARCHAR(24) NOT NULL DEFAULT 'open',
              kb_best_score VARCHAR(24) NULL,
              article_id INT NULL,
              notes TEXT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              resolved_at DATETIME NULL,
              INDEX ix_eng_unanswered_status (status),
              INDEX ix_eng_unanswered_session (session_id),
              INDEX ix_eng_unanswered_created (created_at)
            )
            """
        )
    )


async def ensure_safeguarding_tables(conn: AsyncConnection) -> None:
    """Extend safeguarding_cases and add officer / note / action / attachment / audit tables."""
    case_cols = await _existing_columns(conn, "safeguarding_cases")
    if case_cols:
        alters: list[str] = []
        wanted = {
            "jurisdiction": "ADD COLUMN jurisdiction VARCHAR(16) NOT NULL DEFAULT 'school'",
            "student_id": "ADD COLUMN student_id INT NULL",
            "involved_user_id": "ADD COLUMN involved_user_id INT NULL",
            "involved_name": "ADD COLUMN involved_name VARCHAR(200) NULL",
            "tutor_profile_id": "ADD COLUMN tutor_profile_id INT NULL",
            "class_group_id": "ADD COLUMN class_group_id INT NULL",
            "booking_id": "ADD COLUMN booking_id INT NULL",
            "reporter_user_id": "ADD COLUMN reporter_user_id INT NULL",
            "reporter_role": "ADD COLUMN reporter_role VARCHAR(32) NULL",
            "reporter_contact": "ADD COLUMN reporter_contact VARCHAR(255) NULL",
            "assigned_officer_user_id": "ADD COLUMN assigned_officer_user_id INT NULL",
            "immediate_danger": "ADD COLUMN immediate_danger TINYINT(1) NOT NULL DEFAULT 0",
            "report_to_madrasti": "ADD COLUMN report_to_madrasti TINYINT(1) NOT NULL DEFAULT 0",
            "incident_on": "ADD COLUMN incident_on DATE NULL",
            "follow_up_on": "ADD COLUMN follow_up_on DATE NULL",
            "acknowledged_at": "ADD COLUMN acknowledged_at DATETIME NULL",
            "escalated_at": "ADD COLUMN escalated_at DATETIME NULL",
            "closure_reason": "ADD COLUMN closure_reason TEXT NULL",
            "reopen_reason": "ADD COLUMN reopen_reason TEXT NULL",
            "external_referral": "ADD COLUMN external_referral TEXT NULL",
            "context_label": "ADD COLUMN context_label VARCHAR(255) NULL",
        }
        for col, clause in wanted.items():
            if col not in case_cols:
                alters.append(clause)
        for clause in alters:
            await conn.execute(text(f"ALTER TABLE safeguarding_cases {clause}"))
        try:
            await conn.execute(
                text(
                    "UPDATE safeguarding_cases SET status = 'New' WHERE status IN ('Open')"
                )
            )
            await conn.execute(
                text(
                    "UPDATE safeguarding_cases SET status = 'Under Review' WHERE status IN ('Under review')"
                )
            )
            await conn.execute(
                text("UPDATE safeguarding_cases SET severity = 'Medium' WHERE severity IN ('Normal')")
            )
        except Exception:
            pass

    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS safeguarding_officers (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              scope VARCHAR(16) NOT NULL DEFAULT 'school',
              organisation_id INT NULL,
              user_id INT NULL,
              role VARCHAR(16) NOT NULL DEFAULT 'dsl',
              full_name VARCHAR(200) NOT NULL,
              position VARCHAR(120) NULL,
              email VARCHAR(255) NOT NULL,
              phone VARCHAR(64) NULL,
              confirmed TINYINT(1) NOT NULL DEFAULT 0,
              is_active TINYINT(1) NOT NULL DEFAULT 1,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              updated_by_user_id INT NULL,
              INDEX ix_sg_officers_org (organisation_id),
              INDEX ix_sg_officers_user (user_id),
              INDEX ix_sg_officers_scope (scope)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS safeguarding_notes (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              case_id INT NOT NULL,
              author_user_id INT NULL,
              body TEXT NOT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_sg_notes_case (case_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS safeguarding_actions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              case_id INT NOT NULL,
              author_user_id INT NULL,
              action_type VARCHAR(64) NOT NULL DEFAULT 'note',
              body TEXT NOT NULL,
              follow_up_on DATE NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_sg_actions_case (case_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS safeguarding_attachments (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              case_id INT NOT NULL,
              filename VARCHAR(255) NOT NULL,
              storage_key VARCHAR(64) NOT NULL UNIQUE,
              content_type VARCHAR(120) NOT NULL,
              size_bytes INT NOT NULL DEFAULT 0,
              uploaded_by_user_id INT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_sg_att_case (case_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS safeguarding_audit (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              case_id INT NULL,
              organisation_id INT NULL,
              actor_user_id INT NULL,
              action VARCHAR(64) NOT NULL,
              detail VARCHAR(500) NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_sg_audit_case (case_id),
              INDEX ix_sg_audit_org (organisation_id)
            )
            """
        )
    )


async def ensure_quran_track_packs(conn: AsyncConnection) -> None:
    """Programme track fields, recitation review, and tutor credit packs."""
    prog_cols = await _existing_columns(conn, "quran_programmes")
    if prog_cols:
        adds = {
            "goal": "VARCHAR(32) NOT NULL DEFAULT 'memorize'",
            "track": "VARCHAR(32) NOT NULL DEFAULT 'self_study'",
            "start_surah": "INT NULL",
            "start_juz": "INT NULL",
            "days_per_week": "INT NULL",
            "minutes_per_day": "INT NULL",
        }
        for col, ddl in adds.items():
            if col not in prog_cols:
                await conn.execute(text(f"ALTER TABLE quran_programmes ADD COLUMN {col} {ddl}"))
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS quran_recitation_submissions (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              student_id INT NULL,
              muhaffiz_id INT NULL,
              surah INT NOT NULL,
              ayah_from INT NOT NULL,
              ayah_to INT NOT NULL,
              student_recording_id INT NULL,
              student_audio_url VARCHAR(300) NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'pending',
              muhaffiz_recording_id INT NULL,
              muhaffiz_audio_url VARCHAR(300) NULL,
              tajweed_notes TEXT NULL,
              track VARCHAR(32) NOT NULL DEFAULT 'self_study',
              credit_spent TINYINT(1) NOT NULL DEFAULT 0,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              reviewed_at DATETIME NULL,
              INDEX ix_quran_recite_user (user_id),
              INDEX ix_quran_recite_muhaffiz (muhaffiz_id),
              INDEX ix_quran_recite_status (status)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS tutor_credit_packs (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              tutor_profile_id INT NOT NULL,
              kind VARCHAR(16) NOT NULL,
              title VARCHAR(200) NOT NULL,
              quantity INT NOT NULL DEFAULT 1,
              price_gbp DECIMAL(10,2) NOT NULL,
              marketplace_product_id INT NULL,
              status VARCHAR(32) NOT NULL DEFAULT 'Live',
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_tutor_packs_tutor (tutor_profile_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS student_tutor_balances (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              tutor_profile_id INT NOT NULL,
              remaining_live_hours INT NOT NULL DEFAULT 0,
              remaining_recitation_reviews INT NOT NULL DEFAULT 0,
              review_unit_price_gbp DECIMAL(10,2) NULL,
              updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
              UNIQUE KEY uq_student_tutor_balance (user_id, tutor_profile_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS tutor_wallet_credits (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              tutor_profile_id INT NOT NULL,
              source VARCHAR(32) NOT NULL,
              source_id INT NOT NULL,
              gross_gbp DECIMAL(10,2) NOT NULL DEFAULT 0,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_tutor_wallet_credit_source (source, source_id),
              INDEX ix_tutor_wallet_tutor (tutor_profile_id)
            )
            """
        )
    )
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS tutor_hour_uses (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              booking_id INT NOT NULL,
              tutor_profile_id INT NOT NULL,
              user_id INT NOT NULL,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              UNIQUE KEY uq_tutor_hour_use_booking (booking_id)
            )
            """
        )
    )


async def ensure_self_study_boundary(conn: AsyncConnection) -> None:
    """Free Arabic samples, provisional progression, and the mistake queue."""
    lesson_cols = await _existing_columns(conn, "study_lessons")
    if lesson_cols and "is_free_sample" not in lesson_cols:
        await conn.execute(text("ALTER TABLE study_lessons ADD COLUMN is_free_sample TINYINT(1) NOT NULL DEFAULT 0"))
    learner_cols = await _existing_columns(conn, "self_study_learners")
    if learner_cols:
        if "level_override" not in learner_cols:
            await conn.execute(text("ALTER TABLE self_study_learners ADD COLUMN level_override VARCHAR(64) NULL"))
        if "progression_json" not in learner_cols:
            await conn.execute(text("ALTER TABLE self_study_learners ADD COLUMN progression_json TEXT NULL"))
    await conn.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS self_study_mistakes (
              id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
              learner_id INT NOT NULL,
              lesson_id INT NULL,
              prompt VARCHAR(500) NOT NULL,
              expected VARCHAR(500) NULL,
              given_answer VARCHAR(500) NULL,
              resolved TINYINT(1) NOT NULL DEFAULT 0,
              created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
              INDEX ix_ss_mistakes_learner (learner_id),
              INDEX ix_ss_mistakes_lesson (lesson_id)
            )
            """
        )
    )


