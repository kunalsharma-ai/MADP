CREATE TABLE "connect_door" (
	"source_identity_id" uuid PRIMARY KEY NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"reason" text NOT NULL,
	"chosen_by" uuid,
	"chosen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "connect_panel" ADD COLUMN "shut_hash" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "connect_door" ADD CONSTRAINT "connect_door_source_identity_id_source_identity_id_fk" FOREIGN KEY ("source_identity_id") REFERENCES "public"."source_identity"("id") ON DELETE cascade ON UPDATE no action;