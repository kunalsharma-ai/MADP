CREATE TABLE "mapping_assignment" (
	"data_mode" "data_mode" NOT NULL,
	"topic" text NOT NULL,
	"admin_id" uuid NOT NULL,
	"assigned_by" uuid,
	"assigned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mapping_assignment_data_mode_topic_pk" PRIMARY KEY("data_mode","topic")
);
--> statement-breakpoint
ALTER TABLE "mapping_assignment" ADD CONSTRAINT "mapping_assignment_admin_id_admin_user_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."admin_user"("id") ON DELETE cascade ON UPDATE no action;