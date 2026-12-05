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
        if "management_demo" not in org_cols:
            await conn.execute(
                text("ALTER TABLE organisations ADD COLUMN management_demo TINYINT(1) NOT NULL DEFAULT 0")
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

