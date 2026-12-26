CREATE TABLE "survey_project_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"client_id" uuid NOT NULL,
	"project_ref" text NOT NULL,
	"state" text NOT NULL,
	"version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "survey_project_state" ADD CONSTRAINT "survey_project_state_client_id_service_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."service_client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "survey_project_state_key" ON "survey_project_state" USING btree ("client_id","project_ref");