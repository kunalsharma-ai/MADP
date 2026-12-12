CREATE TABLE "business_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"source_member_id" text NOT NULL,
	"person_id" uuid NOT NULL,
	"website" text,
	"company" text,
	"domain" text,
	"input_hash" text NOT NULL,
	"answers_at" timestamp with time zone NOT NULL,
	"auto_status" text NOT NULL,
	"checks" jsonb NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"decision" text,
	"decision_reason" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decided_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "business_check_member_idx" ON "business_check" USING btree ("data_mode","panel","source_member_id");--> statement-breakpoint
CREATE INDEX "business_check_person_idx" ON "business_check" USING btree ("person_id");--> statement-breakpoint
CREATE INDEX "business_check_domain_idx" ON "business_check" USING btree ("data_mode","panel","domain");--> statement-breakpoint
CREATE INDEX "business_check_status_idx" ON "business_check" USING btree ("data_mode","panel","auto_status","decision");