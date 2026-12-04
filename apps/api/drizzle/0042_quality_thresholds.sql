CREATE TABLE "quality_threshold" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"settings" jsonb NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"push_state" text,
	"push_message" text
);
--> statement-breakpoint
CREATE INDEX "quality_threshold_panel_idx" ON "quality_threshold" USING btree ("data_mode","panel","status","decided_at");