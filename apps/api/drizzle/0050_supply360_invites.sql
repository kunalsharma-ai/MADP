CREATE TABLE "survey_delivery" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"client_id" uuid NOT NULL,
	"invitation_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	"status" text NOT NULL,
	"reason" text,
	"mail_id" uuid,
	"event_id" uuid,
	"not_before" timestamp with time zone,
	"status_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reported_status" text,
	"report_attempts" integer DEFAULT 0 NOT NULL,
	"next_report_at" timestamp with time zone DEFAULT now() NOT NULL,
	"report_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reservation_member" ADD COLUMN "refused_reason" text;--> statement-breakpoint
ALTER TABLE "reservation_member" ADD COLUMN "refused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_client" ADD COLUMN "callback_url" text;--> statement-breakpoint
ALTER TABLE "survey_delivery" ADD CONSTRAINT "survey_delivery_client_id_service_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."service_client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_delivery" ADD CONSTRAINT "survey_delivery_invitation_id_survey_invitation_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."survey_invitation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "survey_delivery_invitation_idx" ON "survey_delivery" USING btree ("invitation_id","created_at");--> statement-breakpoint
CREATE INDEX "survey_delivery_status_idx" ON "survey_delivery" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_delivery_mail_key" ON "survey_delivery" USING btree ("mail_id");