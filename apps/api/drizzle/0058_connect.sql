CREATE TABLE "connect_account" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"audience" text NOT NULL,
	"sync" text DEFAULT 'pending' NOT NULL,
	"state" text,
	"active" boolean DEFAULT true NOT NULL,
	"accounts" jsonb NOT NULL,
	"segments" text[] NOT NULL,
	"sent_hash" text,
	"problem" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_try_at" timestamp with time zone,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connect_answer" (
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"member_id" text NOT NULL,
	"notice_at" timestamp with time zone,
	"opted_out_at" timestamp with time zone,
	"guardian_consent_at" timestamp with time zone,
	"guardian_declined_at" timestamp with time zone,
	"changed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "connect_answer_data_mode_panel_member_id_pk" PRIMARY KEY("data_mode","panel","member_id")
);
--> statement-breakpoint
CREATE TABLE "connect_panel" (
	"panel" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"listing" text NOT NULL,
	"origins" text[] NOT NULL,
	"notice_title" text NOT NULL,
	"notice_message" text NOT NULL,
	"guardian_mails" boolean DEFAULT false NOT NULL,
	"privacy_page_updated" boolean DEFAULT false NOT NULL,
	"key_enc" text,
	"read_until" timestamp with time zone,
	"read_at" timestamp with time zone,
	"problem" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connect_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error" text,
	"started_by" uuid,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "connect_segment" (
	"segment" text PRIMARY KEY NOT NULL,
	"no" integer GENERATED ALWAYS AS IDENTITY (sequence name "connect_segment_no_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"enabled" boolean DEFAULT true NOT NULL,
	"sections_off" text[] DEFAULT '{}'::text[] NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connect_setting" (
	"id" text PRIMARY KEY DEFAULT 'connect' NOT NULL,
	"base_url" text,
	"key_enc" text,
	"name_style" text DEFAULT 'full' NOT NULL,
	"auto" boolean DEFAULT false NOT NULL,
	"staff_key_enc" text,
	"staff" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "source_identity" ADD COLUMN "photo_path_enc" text;--> statement-breakpoint
ALTER TABLE "connect_panel" ADD CONSTRAINT "connect_panel_panel_panel_code_fk" FOREIGN KEY ("panel") REFERENCES "public"."panel"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "connect_segment" ADD CONSTRAINT "connect_segment_segment_audience_segment_key_fk" FOREIGN KEY ("segment") REFERENCES "public"."audience_segment"("key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connect_account_sync_idx" ON "connect_account" USING btree ("data_mode","sync");--> statement-breakpoint
CREATE INDEX "connect_account_state_idx" ON "connect_account" USING btree ("data_mode","state");--> statement-breakpoint
CREATE INDEX "connect_account_accounts_idx" ON "connect_account" USING gin ("accounts");--> statement-breakpoint
CREATE INDEX "connect_run_started_idx" ON "connect_run" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "connect_segment_no_idx" ON "connect_segment" USING btree ("no");--> statement-breakpoint
-- Who may do what in Connect (matches src/auth/permissions.ts DEFAULT_ROLES); other roles get it in the console.
UPDATE "admin_role" r SET "permissions" = r."permissions" || g.add
  FROM (VALUES
    ('super_admin', ARRAY['connect.read','connect.manage','connect.publish','connect.moderate']::text[]),
    ('brand_admin', ARRAY['connect.read','connect.publish','connect.moderate']::text[]),
    ('panel_manager', ARRAY['connect.read','connect.publish']::text[]),
    ('support_lead', ARRAY['connect.read','connect.moderate']::text[]),
    ('teen_safeguarding', ARRAY['connect.read','connect.moderate']::text[])
  ) AS g(key, add)
  WHERE r."system" AND r."key" = g.key AND NOT ('connect.read' = ANY(r."permissions"));
