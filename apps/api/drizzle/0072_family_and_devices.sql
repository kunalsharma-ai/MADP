CREATE TABLE "guardian_teen" (
	"data_mode" "data_mode" NOT NULL,
	"guardian_id" uuid NOT NULL,
	"teen_membership_id" uuid NOT NULL,
	"relation" text,
	"permission_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guardian" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"email_hash" text NOT NULL,
	"panel_membership_id" uuid NOT NULL,
	"own_account" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"asked_count" smallint DEFAULT 0 NOT NULL,
	"last_asked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "teen_survey_review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"client_id" uuid NOT NULL,
	"project_ref" text NOT NULL,
	"name" text,
	"minutes" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audience_reservation" ADD COLUMN "audience" text DEFAULT 'adults' NOT NULL;--> statement-breakpoint
ALTER TABLE "source_identity" ADD COLUMN "device_kind" text;--> statement-breakpoint
ALTER TABLE "source_identity" ADD COLUMN "device_os" text;--> statement-breakpoint
ALTER TABLE "source_identity" ADD COLUMN "device_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "guardian_teen" ADD CONSTRAINT "guardian_teen_guardian_id_guardian_id_fk" FOREIGN KEY ("guardian_id") REFERENCES "public"."guardian"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian_teen" ADD CONSTRAINT "guardian_teen_teen_membership_id_panel_membership_id_fk" FOREIGN KEY ("teen_membership_id") REFERENCES "public"."panel_membership"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_panel_panel_code_fk" FOREIGN KEY ("panel") REFERENCES "public"."panel"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guardian" ADD CONSTRAINT "guardian_panel_membership_id_panel_membership_id_fk" FOREIGN KEY ("panel_membership_id") REFERENCES "public"."panel_membership"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "teen_survey_review" ADD CONSTRAINT "teen_survey_review_client_id_service_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."service_client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "guardian_teen_key" ON "guardian_teen" USING btree ("guardian_id","teen_membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "guardian_teen_active_key" ON "guardian_teen" USING btree ("teen_membership_id") WHERE active;--> statement-breakpoint
CREATE UNIQUE INDEX "guardian_email_key" ON "guardian" USING btree ("data_mode","panel","email_hash");--> statement-breakpoint
CREATE INDEX "guardian_membership_idx" ON "guardian" USING btree ("panel_membership_id");--> statement-breakpoint
CREATE UNIQUE INDEX "teen_survey_review_key" ON "teen_survey_review" USING btree ("client_id","project_ref");--> statement-breakpoint
-- Parents and Teens & surveys are sections of their own; whoever had the Teen Panel keeps the same rights on both.
UPDATE "admin_role" SET "access" = jsonb_set(jsonb_set("access", '{sections}',
    jsonb_build_object('parents', "access"->'sections'->'teens', 'teen_surveys', "access"->'sections'->'teens') || ("access"->'sections')),
    '{locked}', CASE WHEN "access"->'locked' ? 'teens' THEN ("access"->'locked') || '["parents","teen_surveys"]'::jsonb
      ELSE COALESCE("access"->'locked', '[]'::jsonb) END)
  WHERE jsonb_typeof("access"->'sections'->'teens') = 'array';--> statement-breakpoint
UPDATE "admin_user" SET "access" = jsonb_set(jsonb_set("access", '{sections}',
    jsonb_build_object('parents', "access"->'sections'->'teens', 'teen_surveys', "access"->'sections'->'teens') || ("access"->'sections')),
    '{locked}', CASE WHEN "access"->'locked' ? 'teens' THEN ("access"->'locked') || '["parents","teen_surveys"]'::jsonb
      ELSE COALESCE("access"->'locked', '[]'::jsonb) END)
  WHERE jsonb_typeof("access"->'sections'->'teens') = 'array';
