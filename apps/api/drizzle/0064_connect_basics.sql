CREATE TABLE "connect_basics" (
	"person_id" uuid PRIMARY KEY NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"sent_hash" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"checked_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "source_identity" ADD COLUMN "extra_contact_enc" text;--> statement-breakpoint
CREATE INDEX "connect_basics_checked_idx" ON "connect_basics" USING btree ("data_mode","checked_at");