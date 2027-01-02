ALTER TABLE "connect_answer" ADD COLUMN "parent_join_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "guardian_teen" ADD COLUMN "connect_asks" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "guardian_teen" ADD COLUMN "connect_asked_at" timestamp with time zone;