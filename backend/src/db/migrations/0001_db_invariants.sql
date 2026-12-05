-- Database invariants (PRD v3 §6.7).
-- Every API write runs in a transaction that sets app.user_id / app.role (see DbService.tx).
-- When app.role is unset (manual SQL, scripts) role checks are skipped but state machines still apply.
-- Custom SQLSTATEs are translated to API errors in src/db/db-errors.ts:
--   HL409 INVALID_TRANSITION   HL410 LAST_ADMIN   HL403 FORBIDDEN

CREATE OR REPLACE FUNCTION app_role() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.role', true), '')
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.user_id', true), '')::uuid
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_override() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.override', true), '') = 'on'
$$;
--> statement-breakpoint

-- ───────────────────────── updated_at ─────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema
    WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_set_updated_at ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;
--> statement-breakpoint

-- ───────────────────────── application state machine (PRD §5.1) ─────────────────────────
CREATE OR REPLACE FUNCTION stage_rank(s application_stage) RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE s
    WHEN 'APPLIED' THEN 1 WHEN 'UNDER_REVIEW' THEN 2 WHEN 'SHORTLISTED' THEN 3
    WHEN 'INTERVIEW' THEN 4 WHEN 'OFFERED' THEN 5 WHEN 'HIRED' THEN 6 ELSE NULL END
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION enforce_application_stage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.stage <> 'APPLIED' THEN
      RAISE EXCEPTION USING ERRCODE = 'HL409', MESSAGE = 'INVALID_TRANSITION', DETAIL = 'New applications start at APPLIED';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.stage = OLD.stage OR app_override() THEN
    RETURN NEW;
  END IF;

  IF OLD.stage IN ('HIRED', 'REJECTED', 'WITHDRAWN') THEN
    RAISE EXCEPTION USING ERRCODE = 'HL409', MESSAGE = 'INVALID_TRANSITION',
      DETAIL = format('%s is final', OLD.stage);
  END IF;

  IF NEW.stage = 'WITHDRAWN' THEN
    IF app_role() IS NOT NULL AND app_role() <> 'STUDENT' THEN
      RAISE EXCEPTION USING ERRCODE = 'HL403', MESSAGE = 'FORBIDDEN', DETAIL = 'Only the student can withdraw';
    END IF;
  ELSIF NEW.stage = 'REJECTED' THEN
    IF app_role() IS NOT NULL AND app_role() <> 'COMPANY_USER' THEN
      RAISE EXCEPTION USING ERRCODE = 'HL403', MESSAGE = 'FORBIDDEN', DETAIL = 'Only the company can reject';
    END IF;
  ELSE
    IF app_role() IS NOT NULL AND app_role() <> 'COMPANY_USER' THEN
      RAISE EXCEPTION USING ERRCODE = 'HL403', MESSAGE = 'FORBIDDEN', DETAIL = 'Only the company can move stages';
    END IF;
    IF stage_rank(NEW.stage) <= stage_rank(OLD.stage) THEN
      RAISE EXCEPTION USING ERRCODE = 'HL409', MESSAGE = 'INVALID_TRANSITION',
        DETAIL = format('Cannot move from %s back to %s', OLD.stage, NEW.stage);
    END IF;
  END IF;

  IF NEW.stage IN ('HIRED', 'REJECTED', 'WITHDRAWN') THEN
    NEW.closed_at := now();
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_application_stage BEFORE INSERT OR UPDATE OF stage ON applications
  FOR EACH ROW EXECUTE FUNCTION enforce_application_stage();
--> statement-breakpoint

-- ───────────────────────── company state machine (PRD §3.2) ─────────────────────────
CREATE OR REPLACE FUNCTION enforce_company_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  is_staff boolean := app_role() IN ('PORTAL_HR', 'MASTER_ADMIN');
  role_set boolean := app_role() IS NOT NULL;
BEGIN
  IF NEW.status <> OLD.status AND NOT app_override() THEN
    IF NOT (
         (OLD.status = 'PENDING_ADMIN' AND NEW.status IN ('IN_REVIEW', 'ACTIVE'))
      OR (OLD.status = 'IN_REVIEW'     AND NEW.status IN ('ACTIVE', 'REJECTED'))
      OR (OLD.status = 'ACTIVE'        AND NEW.status = 'SUSPENDED')
      OR (OLD.status = 'SUSPENDED'     AND NEW.status = 'ACTIVE')
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'HL409', MESSAGE = 'INVALID_TRANSITION',
        DETAIL = format('Company cannot move from %s to %s', OLD.status, NEW.status);
    END IF;
    -- Leaving PENDING_ADMIN happens when the admin verifies their email (system action);
    -- every other company decision is HiLabs staff only.
    IF OLD.status <> 'PENDING_ADMIN' AND role_set AND NOT is_staff THEN
      RAISE EXCEPTION USING ERRCODE = 'HL403', MESSAGE = 'FORBIDDEN', DETAIL = 'Only HiLabs staff can change company status';
    END IF;
  END IF;

  IF role_set AND NOT is_staff AND (
       NEW.contact_reveal_stage IS DISTINCT FROM OLD.contact_reveal_stage
    OR NEW.talent_scope IS DISTINCT FROM OLD.talent_scope
    OR NEW.assigned_portal_hr_id IS DISTINCT FROM OLD.assigned_portal_hr_id
    OR NEW.verification_checklist IS DISTINCT FROM OLD.verification_checklist
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'HL403', MESSAGE = 'FORBIDDEN', DETAIL = 'Company permissions are HiLabs staff only';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_company_rules BEFORE UPDATE ON companies
  FOR EACH ROW EXECUTE FUNCTION enforce_company_rules();
--> statement-breakpoint

-- ───────────────────────── membership state machine + last admin (PRD §3.3) ─────────────────────────
CREATE OR REPLACE FUNCTION enforce_membership_rules() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE other_admins int;
BEGIN
  IF NEW.status <> OLD.status AND NOT app_override() THEN
    IF NOT (
         (OLD.status = 'PENDING'     AND NEW.status IN ('ACTIVE', 'REJECTED'))
      OR (OLD.status = 'ACTIVE'      AND NEW.status = 'DEACTIVATED')
      OR (OLD.status IN ('REJECTED', 'DEACTIVATED') AND NEW.status IN ('PENDING', 'ACTIVE'))
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'HL409', MESSAGE = 'INVALID_TRANSITION',
        DETAIL = format('Membership cannot move from %s to %s', OLD.status, NEW.status);
    END IF;
  END IF;

  IF OLD.role = 'COMPANY_ADMIN' AND OLD.status = 'ACTIVE'
     AND (NEW.role <> 'COMPANY_ADMIN' OR NEW.status <> 'ACTIVE') THEN
    -- Serialise concurrent admin changes on the same company.
    PERFORM 1 FROM companies WHERE id = OLD.company_id FOR UPDATE;
    SELECT count(*) INTO other_admins FROM company_memberships
      WHERE company_id = OLD.company_id AND id <> OLD.id AND role = 'COMPANY_ADMIN' AND status = 'ACTIVE';
    IF other_admins = 0 THEN
      RAISE EXCEPTION USING ERRCODE = 'HL410', MESSAGE = 'LAST_ADMIN',
        DETAIL = 'The last active company admin cannot be removed or demoted';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_membership_rules BEFORE UPDATE ON company_memberships
  FOR EACH ROW EXECUTE FUNCTION enforce_membership_rules();
--> statement-breakpoint

-- ───────────────────────── job state machine (PRD §8.9) ─────────────────────────
CREATE OR REPLACE FUNCTION enforce_job_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status <> OLD.status AND NOT app_override() THEN
    IF NOT (
         (OLD.status = 'DRAFT'     AND NEW.status = 'PUBLISHED')
      OR (OLD.status = 'PUBLISHED' AND NEW.status = 'CLOSED')
    ) THEN
      RAISE EXCEPTION USING ERRCODE = 'HL409', MESSAGE = 'INVALID_TRANSITION',
        DETAIL = format('Job cannot move from %s to %s', OLD.status, NEW.status);
    END IF;
    IF NEW.status = 'PUBLISHED' THEN NEW.published_at := coalesce(NEW.published_at, now()); END IF;
    IF NEW.status = 'CLOSED' THEN NEW.closed_at := coalesce(NEW.closed_at, now()); END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_job_status BEFORE UPDATE OF status ON jobs
  FOR EACH ROW EXECUTE FUNCTION enforce_job_status();
--> statement-breakpoint

-- ───────────────────────── staff-only tables ─────────────────────────
CREATE OR REPLACE FUNCTION enforce_master_admin_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF app_role() IS NOT NULL AND app_role() <> 'MASTER_ADMIN' THEN
    RAISE EXCEPTION USING ERRCODE = 'HL403', MESSAGE = 'FORBIDDEN', DETAIL = format('%s is HiLabs Admin only', TG_TABLE_NAME);
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_platform_settings_admin BEFORE INSERT OR UPDATE OR DELETE ON platform_settings
  FOR EACH ROW EXECUTE FUNCTION enforce_master_admin_only();
--> statement-breakpoint
CREATE TRIGGER trg_feature_flags_admin BEFORE INSERT OR UPDATE OR DELETE ON feature_flags
  FOR EACH ROW EXECUTE FUNCTION enforce_master_admin_only();
--> statement-breakpoint

-- ───────────────────────── audit log (before/after snapshots) ─────────────────────────
-- TG_ARGV[0]: column holding the company id ('id' for companies, '' when not company-scoped).
CREATE OR REPLACE FUNCTION audit_row_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  before_row jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) - 'password_hash' - 'token_hash' END;
  after_row  jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) - 'password_hash' - 'token_hash' END;
  company_col text := coalesce(TG_ARGV[0], '');
  row_data jsonb := coalesce(after_row, before_row);
BEGIN
  IF TG_OP = 'UPDATE' AND (before_row - 'updated_at' - 'version') = (after_row - 'updated_at' - 'version') THEN
    RETURN NULL;
  END IF;
  INSERT INTO audit_logs (actor_user_id, actor_role, action, target_type, target_id, company_id, before, after, request_id, ip)
  VALUES (
    app_user_id(),
    app_role(),
    lower(TG_OP),
    TG_TABLE_NAME,
    row_data ->> 'id',
    CASE WHEN company_col <> '' THEN (row_data ->> company_col)::uuid END,
    before_row,
    after_row,
    nullif(current_setting('app.request_id', true), ''),
    nullif(current_setting('app.ip', true), '')
  );
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON companies
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON company_memberships
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('company_id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON company_domains
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('company_id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON hr_invitations
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('company_id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON company_registration_invitations
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('company_id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON jobs
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('company_id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON applications
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('company_id');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON student_allowlist_entries
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON programs
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON reapply_grants
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON platform_settings
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON feature_flags
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint
-- Users: only identity-relevant changes, not login counters.
CREATE TRIGGER trg_audit_insert AFTER INSERT ON users
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint
CREATE TRIGGER trg_audit_update AFTER UPDATE OF role, status, email ON users
  FOR EACH ROW EXECUTE FUNCTION audit_row_change('');
--> statement-breakpoint

-- ───────────────────────── Supabase lock-down ─────────────────────────
-- The API connects as the table owner and bypasses RLS. Enabling RLS with no policies
-- means Supabase's auto-generated Data API (anon / authenticated keys) can read nothing.
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated';
    EXECUTE 'ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated';
  END IF;
END $$;
--> statement-breakpoint

-- ───────────────────────── seed rows ─────────────────────────
INSERT INTO platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
