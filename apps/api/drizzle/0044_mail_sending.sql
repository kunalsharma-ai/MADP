CREATE TABLE "mail_control" (
	"scope" text PRIMARY KEY NOT NULL,
	"live" boolean DEFAULT false NOT NULL,
	"daily_limit" integer DEFAULT 500 NOT NULL,
	"test_addresses" text[] DEFAULT '{}'::text[] NOT NULL,
	"reason" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "mail_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"source" text NOT NULL,
	"master_person_id" uuid,
	"event_id" uuid,
	"automation_id" uuid,
	"step" integer,
	"campaign_id" uuid,
	"template_version_id" uuid NOT NULL,
	"to_enc" text NOT NULL,
	"to_masked" text,
	"subject" text NOT NULL,
	"body_html" text NOT NULL,
	"body_text" text NOT NULL,
	"unsubscribe_url" text,
	"status" text DEFAULT 'queued' NOT NULL,
	"not_before" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "automation" ADD COLUMN "send_live" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "automation" ADD COLUMN "skip_steps" integer[] DEFAULT '{}'::integer[] NOT NULL;--> statement-breakpoint
CREATE INDEX "mail_outbox_due_idx" ON "mail_outbox" USING btree ("status","not_before");--> statement-breakpoint
CREATE INDEX "mail_outbox_panel_idx" ON "mail_outbox" USING btree ("panel","status","sent_at");--> statement-breakpoint
CREATE INDEX "mail_outbox_automation_idx" ON "mail_outbox" USING btree ("automation_id","status");