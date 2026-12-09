CREATE TABLE "account_action" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"member_id" text NOT NULL,
	"data_request_id" text,
	"action" text NOT NULL,
	"requested_kind" text,
	"days" integer,
	"state" text DEFAULT 'active' NOT NULL,
	"due_at" timestamp with time zone,
	"reason" text NOT NULL,
	"applied_by" uuid,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"ended_by" uuid,
	"end_reason" text,
	"attempts" smallint DEFAULT 0 NOT NULL,
	"last_error" text,
	"next_try_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "account_action" ADD CONSTRAINT "account_action_panel_panel_code_fk" FOREIGN KEY ("panel") REFERENCES "public"."panel"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_action" ADD CONSTRAINT "account_action_applied_by_admin_user_id_fk" FOREIGN KEY ("applied_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "account_action" ADD CONSTRAINT "account_action_ended_by_admin_user_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_action_due_idx" ON "account_action" USING btree ("state","action","due_at");--> statement-breakpoint
CREATE INDEX "account_action_member_idx" ON "account_action" USING btree ("panel","data_mode","member_id");