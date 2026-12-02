CREATE TABLE "support_action_limit" (
	"action_code" text NOT NULL,
	"panel" text DEFAULT '' NOT NULL,
	"max_count" integer NOT NULL,
	"window_hours" integer NOT NULL,
	"per" text DEFAULT 'member' NOT NULL,
	"max_value" integer,
	"daily_total_value" integer,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_action_limit_action_code_panel_pk" PRIMARY KEY("action_code","panel")
);
--> statement-breakpoint
CREATE TABLE "support_action_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ticket_id" bigint NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"member_id" text NOT NULL,
	"action_code" text NOT NULL,
	"ref" text DEFAULT '' NOT NULL,
	"value" integer,
	"idempotency_key" text NOT NULL,
	"request" jsonb NOT NULL,
	"response" jsonb,
	"success" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_action_log_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "support_attachment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" bigint NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"data_b64" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_automation_setting" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope" text NOT NULL,
	"panel" text DEFAULT '' NOT NULL,
	"intent_code" text DEFAULT '' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"paused_until" timestamp with time zone,
	"ack_when_off" boolean DEFAULT true NOT NULL,
	"require_approval" boolean DEFAULT false NOT NULL,
	"incident_message" text,
	"incident_until" timestamp with time zone,
	"reason" text,
	"pause_end_logged" boolean DEFAULT true NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_daily_metric" (
	"day" date NOT NULL,
	"panel" text NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"data" jsonb NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_daily_metric_data_mode_panel_day_pk" PRIMARY KEY("data_mode","panel","day")
);
--> statement-breakpoint
CREATE TABLE "support_deflection" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"panel" text NOT NULL,
	"article_id" uuid,
	"helpful" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_draft" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" bigint NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"template_key" text,
	"template_variant" smallint,
	"rule_id" text,
	"next_status" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_email_outbox" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"message_id" bigint NOT NULL,
	"ticket_id" bigint NOT NULL,
	"panel" text NOT NULL,
	"to_enc" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"status" text DEFAULT 'PENDING' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_email_outbox_message_id_unique" UNIQUE("message_id")
);
--> statement-breakpoint
CREATE TABLE "support_faq_article" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"panel" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"topic" text DEFAULT 'other' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"helpful_yes" integer DEFAULT 0 NOT NULL,
	"helpful_no" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_feedback" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ticket_id" bigint NOT NULL,
	"intent_code" text,
	"rule_id" text,
	"solved" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_idempotency" (
	"panel" text NOT NULL,
	"key" text NOT NULL,
	"response" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_idempotency_panel_key_pk" PRIMARY KEY("panel","key")
);
--> statement-breakpoint
CREATE TABLE "support_intake_nonce" (
	"nonce" text PRIMARY KEY NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_intent_keyword" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"intent_code" text NOT NULL,
	"keyword" text NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"weight" smallint DEFAULT 2 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_intent" (
	"code" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"sub_category" text NOT NULL,
	"panel_scope" text[] NOT NULL,
	"member_label_en" text NOT NULL,
	"member_label_hi" text,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" smallint DEFAULT 100 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_job" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"ticket_id" bigint NOT NULL,
	"run_at" timestamp with time zone DEFAULT now() NOT NULL,
	"state" text DEFAULT 'queued' NOT NULL,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_job_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "support_message" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ticket_id" bigint NOT NULL,
	"sender" text NOT NULL,
	"agent_id" uuid,
	"body" text NOT NULL,
	"template_key" text,
	"template_variant" smallint,
	"attachment_id" uuid,
	"clarify_options" jsonb,
	"email_message_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_ready_reply" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"panel" text DEFAULT '' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"intent_code" text DEFAULT '' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"uses" integer DEFAULT 0 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_rule" (
	"id" text PRIMARY KEY NOT NULL,
	"intent_code" text NOT NULL,
	"panel_scope" text[] NOT NULL,
	"priority" integer NOT NULL,
	"conditions" jsonb NOT NULL,
	"action_code" text,
	"action_value" text,
	"template_key" text NOT NULL,
	"fail_template_key" text DEFAULT 'TPL-ESCALATED' NOT NULL,
	"next_status" text DEFAULT 'AUTO_REPLIED' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_sensitive_word" (
	"word" text PRIMARY KEY NOT NULL,
	"language" text DEFAULT 'en' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_setting" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"secret_enc" text,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_suggestion" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" bigint NOT NULL,
	"panel" text NOT NULL,
	"intent_code" text NOT NULL,
	"keywords" text[] DEFAULT '{}'::text[] NOT NULL,
	"subject" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"suggested_by" uuid NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_synonym" (
	"word" text PRIMARY KEY NOT NULL,
	"maps_to" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_key" text NOT NULL,
	"panel" text NOT NULL,
	"language" text NOT NULL,
	"variant_no" smallint DEFAULT 1 NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_ticket" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"ticket_no" text NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"member_id" text NOT NULL,
	"member_email_enc" text NOT NULL,
	"member_email_masked" text NOT NULL,
	"member_first_name" text,
	"language" text DEFAULT 'en' NOT NULL,
	"category" text NOT NULL,
	"sub_category" text,
	"intent_code" text,
	"survey_ref" text,
	"redemption_ref" text,
	"status" text DEFAULT 'NEW' NOT NULL,
	"automation_mode" text DEFAULT 'AUTO' NOT NULL,
	"handoff_reason" text,
	"assigned_agent_id" uuid,
	"locked_until" timestamp with time zone,
	"locked_by" uuid,
	"priority" smallint DEFAULT 3 NOT NULL,
	"matched_rule_id" text,
	"not_solved_count" smallint DEFAULT 0 NOT NULL,
	"reopened_count" smallint DEFAULT 0 NOT NULL,
	"clarify_count" smallint DEFAULT 0 NOT NULL,
	"resolved_by" text,
	"tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"last_snapshot" jsonb,
	"last_trace" jsonb,
	"sla_due_at" timestamp with time zone,
	"sla_breached_at" timestamp with time zone,
	"first_reply_at" timestamp with time zone,
	"last_member_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_reply_at" timestamp with time zone,
	"member_unread" smallint DEFAULT 0 NOT NULL,
	"resolved_at" timestamp with time zone,
	"anonymised_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "support_ticket_ticket_no_unique" UNIQUE("ticket_no")
);
--> statement-breakpoint
CREATE TABLE "support_unmatched_log" (
	"ticket_id" bigint PRIMARY KEY NOT NULL,
	"panel" text NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"normalised_text" text NOT NULL,
	"reviewed" boolean DEFAULT false NOT NULL,
	"converted_to_intent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "support_version" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text NOT NULL,
	"version" integer NOT NULL,
	"data" jsonb NOT NULL,
	"actor_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "support_attachment" ADD CONSTRAINT "support_attachment_ticket_id_support_ticket_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_ticket"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_draft" ADD CONSTRAINT "support_draft_ticket_id_support_ticket_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_ticket"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "support_message" ADD CONSTRAINT "support_message_ticket_id_support_ticket_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_ticket"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "support_action_ticket_idx" ON "support_action_log" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "support_action_member_idx" ON "support_action_log" USING btree ("panel","member_id","action_code","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "support_automation_scope_uq" ON "support_automation_setting" USING btree ("scope","panel","intent_code");--> statement-breakpoint
CREATE INDEX "support_deflection_panel_idx" ON "support_deflection" USING btree ("panel","created_at");--> statement-breakpoint
CREATE INDEX "support_draft_ticket_idx" ON "support_draft" USING btree ("ticket_id","state");--> statement-breakpoint
CREATE INDEX "support_outbox_status_idx" ON "support_email_outbox" USING btree ("status","next_attempt_at");--> statement-breakpoint
CREATE INDEX "support_faq_panel_idx" ON "support_faq_article" USING btree ("panel","language","active");--> statement-breakpoint
CREATE INDEX "support_feedback_ticket_idx" ON "support_feedback" USING btree ("ticket_id");--> statement-breakpoint
CREATE UNIQUE INDEX "support_keyword_uq" ON "support_intent_keyword" USING btree ("intent_code","keyword","language");--> statement-breakpoint
CREATE UNIQUE INDEX "support_intent_cat_uq" ON "support_intent" USING btree ("category","sub_category");--> statement-breakpoint
CREATE INDEX "support_job_due_idx" ON "support_job" USING btree ("state","run_at");--> statement-breakpoint
CREATE INDEX "support_message_ticket_idx" ON "support_message" USING btree ("ticket_id","created_at");--> statement-breakpoint
CREATE INDEX "support_rule_eval_idx" ON "support_rule" USING btree ("intent_code","active","priority");--> statement-breakpoint
CREATE UNIQUE INDEX "support_template_uq" ON "support_template" USING btree ("template_key","panel","language","variant_no");--> statement-breakpoint
CREATE UNIQUE INDEX "support_ticket_idem_uq" ON "support_ticket" USING btree ("panel","idempotency_key");--> statement-breakpoint
CREATE INDEX "support_ticket_member_idx" ON "support_ticket" USING btree ("panel","member_id","status");--> statement-breakpoint
CREATE INDEX "support_ticket_queue_idx" ON "support_ticket" USING btree ("automation_mode","status","priority","sla_due_at");--> statement-breakpoint
CREATE INDEX "support_ticket_created_idx" ON "support_ticket" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "support_version_entity_idx" ON "support_version" USING btree ("entity","entity_id","version");