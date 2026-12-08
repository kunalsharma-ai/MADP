CREATE TABLE "social_follow" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"source_id" text NOT NULL,
	"source_member_id" text NOT NULL,
	"platform" text NOT NULL,
	"status" text NOT NULL,
	"points" integer DEFAULT 0 NOT NULL,
	"requested_at" timestamp with time zone,
	"decided_at" timestamp with time zone,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL,
	"awaiting_by" uuid,
	"awaiting_reason" text,
	"awaiting_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "social_follow_source_idx" ON "social_follow" USING btree ("data_mode","panel","source_id");--> statement-breakpoint
CREATE INDEX "social_follow_member_idx" ON "social_follow" USING btree ("data_mode","panel","source_member_id","status");