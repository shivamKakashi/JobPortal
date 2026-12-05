CREATE TABLE "job_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"job_id" uuid NOT NULL,
	"student_user_id" uuid NOT NULL,
	"invited_by" uuid NOT NULL,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"email_enabled" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_preferences_user_id_type_pk" PRIMARY KEY("user_id","type")
);
--> statement-breakpoint
CREATE TABLE "resume_parses" (
	"resume_id" uuid PRIMARY KEY NOT NULL,
	"file_id" uuid NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"text" text,
	"parsed" jsonb,
	"error" text,
	"parsed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "search_filters" (
	"key" text PRIMARY KEY NOT NULL,
	"config" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"author_user_id" uuid NOT NULL,
	"from_hilabs" boolean NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "match_score" integer;--> statement-breakpoint
ALTER TABLE "applications" ADD COLUMN "match_breakdown" jsonb;--> statement-breakpoint
ALTER TABLE "job_invitations" ADD CONSTRAINT "job_invitations_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_invitations" ADD CONSTRAINT "job_invitations_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_invitations" ADD CONSTRAINT "job_invitations_student_user_id_users_id_fk" FOREIGN KEY ("student_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_invitations" ADD CONSTRAINT "job_invitations_invited_by_users_id_fk" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_parses" ADD CONSTRAINT "resume_parses_resume_id_student_resumes_id_fk" FOREIGN KEY ("resume_id") REFERENCES "public"."student_resumes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resume_parses" ADD CONSTRAINT "resume_parses_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "search_filters" ADD CONSTRAINT "search_filters_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_author_user_id_users_id_fk" FOREIGN KEY ("author_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_invitations_job_student_key" ON "job_invitations" USING btree ("job_id","student_user_id");--> statement-breakpoint
CREATE INDEX "support_messages_company_idx" ON "support_messages" USING btree ("company_id","created_at");--> statement-breakpoint
-- Same lock-down as 0001: RLS on, no policies, nothing granted to Supabase's anon/authenticated roles.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['job_invitations', 'notification_preferences', 'resume_parses', 'search_filters', 'support_messages'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated';
  END IF;
END $$;
--> statement-breakpoint
CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON notification_preferences FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_set_updated_at BEFORE UPDATE ON search_filters FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_search_filters_admin BEFORE INSERT OR UPDATE OR DELETE ON search_filters
  FOR EACH ROW EXECUTE FUNCTION enforce_master_admin_only();
--> statement-breakpoint
CREATE TRIGGER trg_audit AFTER INSERT OR UPDATE OR DELETE ON search_filters
  FOR EACH ROW EXECUTE FUNCTION audit_row_change();
--> statement-breakpoint
-- Features shipped after P0 start switched off; HiLabs Admin turns them on (PRD §7.10).
INSERT INTO feature_flags (key, enabled, description) VALUES
  ('invite_to_apply', true, 'Companies can invite talent-search results to apply (P1)'),
  ('bulk_stage_moves', true, 'Recruiters can move many applicants at once (P1)'),
  ('resume_parsing', false, 'Extract text and fields from uploaded resumes (P2)'),
  ('ai_match_score', false, 'Score applicants against the job and allow sort=matchScore (P2)'),
  ('support_messages', false, 'In-app messages between companies and HiLabs (P2)')
ON CONFLICT (key) DO NOTHING;
--> statement-breakpoint
INSERT INTO search_filters (key, config) VALUES
  ('default', '{"locations": [], "featuredSkillIds": [], "salaryBands": []}')
ON CONFLICT (key) DO NOTHING;
