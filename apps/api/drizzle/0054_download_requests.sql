CREATE TABLE "download_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"brand" text NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"format" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"rows" integer,
	"columns" text[] NOT NULL,
	"scope" text,
	"pii" boolean NOT NULL,
	"needs" text[] NOT NULL,
	"audit" jsonb NOT NULL,
	"file_enc" text,
	"reason" text NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"requested_by" uuid,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"expires_at" timestamp with time zone,
	"downloaded_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "download_request" ADD CONSTRAINT "download_request_requested_by_admin_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "download_request" ADD CONSTRAINT "download_request_decided_by_admin_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "download_request_state_idx" ON "download_request" USING btree ("state","requested_at");--> statement-breakpoint
CREATE INDEX "download_request_requester_idx" ON "download_request" USING btree ("requested_by","requested_at");--> statement-breakpoint
-- Super Admin may approve downloads (matches src/auth/permissions.ts DEFAULT_ROLES); other roles get it in the console.
UPDATE "admin_role" SET "permissions" = "permissions" || ARRAY['export.approve']::text[]
  WHERE "system" AND "key" = 'super_admin' AND NOT ('export.approve' = ANY("permissions"));
