CREATE TABLE "social_reward" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"source_id" text NOT NULL,
	"source_member_id" text NOT NULL,
	"activity" text NOT NULL,
	"platform" text NOT NULL,
	"status" text NOT NULL,
	"points" integer NOT NULL,
	"approved_points" integer,
	"approved_by" uuid,
	"approved_at" timestamp with time zone,
	"link_hash" text,
	"account_hash" text,
	"shot_hash" text,
	"submitted_at" timestamp with time zone NOT NULL,
	"keep_until" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"credited_at" timestamp with time zone,
	"link_state" text,
	"link_checked_at" timestamp with time zone,
	"final_check" boolean DEFAULT false NOT NULL,
	"problem" text,
	"next_try_at" timestamp with time zone,
	"awaiting_by" uuid,
	"awaiting_points" integer,
	"awaiting_reason" text,
	"awaiting_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "social_reward_source_idx" ON "social_reward" USING btree ("data_mode","panel","source_id");--> statement-breakpoint
CREATE INDEX "social_reward_link_idx" ON "social_reward" USING btree ("data_mode","link_hash");--> statement-breakpoint
CREATE INDEX "social_reward_account_idx" ON "social_reward" USING btree ("data_mode","account_hash");--> statement-breakpoint
CREATE INDEX "social_reward_shot_idx" ON "social_reward" USING btree ("data_mode","shot_hash");