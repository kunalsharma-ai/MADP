ALTER TABLE "survey_card" ADD COLUMN "reached_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "mail_outbox_person_idx" ON "mail_outbox" USING btree ("master_person_id","created_at");--> statement-breakpoint
CREATE INDEX "mail_outbox_to_idx" ON "mail_outbox" USING btree ("panel","to_masked","created_at") WHERE master_person_id is null;