CREATE TABLE "survey_card" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"client_id" uuid NOT NULL,
	"project_ref" text NOT NULL,
	"panel" text NOT NULL,
	"panel_membership_id" uuid NOT NULL,
	"invitation_id" uuid,
	"link_enc" text,
	"loi_minutes" integer,
	"closes_at" timestamp with time zone,
	"chosen_at" timestamp with time zone,
	"chosen_by" uuid,
	"points" integer,
	"decision" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"decision_reason" text,
	"panel_state" text,
	"pushed_hash" text,
	"next_push_at" timestamp with time zone,
	"rev" integer DEFAULT 0 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"push_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "survey_project" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"client_id" uuid NOT NULL,
	"project_ref" text NOT NULL,
	"name" text NOT NULL,
	"minutes" integer,
	"points" integer DEFAULT 0 NOT NULL,
	"live" boolean DEFAULT false NOT NULL,
	"audience" text DEFAULT 'all' NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "survey_card" ADD CONSTRAINT "survey_card_client_id_service_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."service_client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_card" ADD CONSTRAINT "survey_card_panel_panel_code_fk" FOREIGN KEY ("panel") REFERENCES "public"."panel"("code") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_card" ADD CONSTRAINT "survey_card_panel_membership_id_panel_membership_id_fk" FOREIGN KEY ("panel_membership_id") REFERENCES "public"."panel_membership"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_card" ADD CONSTRAINT "survey_card_invitation_id_survey_invitation_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."survey_invitation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "survey_project" ADD CONSTRAINT "survey_project_client_id_service_client_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."service_client"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "survey_card_member_key" ON "survey_card" USING btree ("client_id","project_ref","panel_membership_id");--> statement-breakpoint
CREATE INDEX "survey_card_invitation_idx" ON "survey_card" USING btree ("invitation_id");--> statement-breakpoint
CREATE INDEX "survey_card_push_idx" ON "survey_card" USING btree ("next_push_at");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_project_key" ON "survey_project" USING btree ("client_id","project_ref");