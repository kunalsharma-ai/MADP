CREATE TABLE "connect_access_exception" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"allow" boolean NOT NULL,
	"grp" text DEFAULT '' NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connect_setting" ADD COLUMN "access" jsonb;--> statement-breakpoint
ALTER TABLE "connect_setting" ADD COLUMN "access_applied_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "connect_setting" ADD COLUMN "access_applied_by" uuid;--> statement-breakpoint
ALTER TABLE "connect_setting" ADD COLUMN "access_draft" jsonb;--> statement-breakpoint
ALTER TABLE "connect_setting" ADD COLUMN "access_draft_by" uuid;--> statement-breakpoint
ALTER TABLE "connect_setting" ADD COLUMN "access_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "connect_access_exception" ADD CONSTRAINT "connect_access_exception_person_id_master_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."master_person"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "connect_access_exception_group_idx" ON "connect_access_exception" USING btree ("data_mode","grp");