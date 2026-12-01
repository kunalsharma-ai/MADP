CREATE TABLE "session_policy" (
	"id" text PRIMARY KEY NOT NULL,
	"idle_minutes" integer,
	"lifetime_minutes" integer,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "session_policy" ADD CONSTRAINT "session_policy_updated_by_admin_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;