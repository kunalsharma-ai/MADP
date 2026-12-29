CREATE TABLE "survey_question" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"client_id" uuid NOT NULL,
	"ticket_id" bigint NOT NULL,
	"invitation_id" uuid NOT NULL,
	"project_ref" text NOT NULL,
	"panel" text NOT NULL,
	"question" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reported_at" timestamp with time zone,
	"report_attempts" integer DEFAULT 0 NOT NULL,
	"next_report_at" timestamp with time zone DEFAULT now() NOT NULL,
	"report_error" text,
	"answer" text,
	"answered_at" timestamp with time zone,
	"draft_id" uuid
);
--> statement-breakpoint
ALTER TABLE "survey_question" ADD CONSTRAINT "survey_question_client_id_service_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."service_client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_question" ADD CONSTRAINT "survey_question_ticket_id_support_ticket_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "public"."support_ticket"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_question" ADD CONSTRAINT "survey_question_invitation_id_survey_invitation_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."survey_invitation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "survey_question_ticket_key" ON "survey_question" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "survey_question_report_idx" ON "survey_question" USING btree ("client_id","reported_at","next_report_at");