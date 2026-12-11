CREATE TABLE "guardian_reminder_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"registration_id" text NOT NULL,
	"reference" text,
	"step" smallint NOT NULL,
	"via" text NOT NULL,
	"state" text NOT NULL,
	"outbox_id" uuid,
	"error" text,
	"trigger" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guardian_reminder_setting" (
	"panel" text PRIMARY KEY NOT NULL,
	"rules" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"live" boolean DEFAULT false NOT NULL,
	"edited_by" uuid,
	"edited_at" timestamp with time zone,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"reason" text,
	"note" text,
	"last_run_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "guardian_reminder_stop" (
	"panel" text NOT NULL,
	"email_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guardian_reminder_stop_panel_email_hash_pk" PRIMARY KEY("panel","email_hash")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "guardian_reminder_step_uq" ON "guardian_reminder_log" USING btree ("data_mode","panel","registration_id","step");--> statement-breakpoint
CREATE INDEX "guardian_reminder_panel_idx" ON "guardian_reminder_log" USING btree ("panel","created_at");