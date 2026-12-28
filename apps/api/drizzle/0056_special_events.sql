CREATE TABLE "special_event_date" (
	"event_id" text NOT NULL,
	"key" text NOT NULL,
	"source" text NOT NULL,
	"day" date NOT NULL,
	"note" text,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "special_event_date_event_id_key_source_pk" PRIMARY KEY("event_id","key","source")
);
--> statement-breakpoint
CREATE TABLE "special_event_run" (
	"job" text PRIMARY KEY NOT NULL,
	"ok" boolean NOT NULL,
	"message" text NOT NULL,
	"detail" jsonb,
	"version" text,
	"at" timestamp with time zone NOT NULL,
	"ok_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "special_event_setting" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"places" jsonb NOT NULL,
	"country" text DEFAULT 'IN' NOT NULL,
	"force_event_id" text,
	"pause" boolean DEFAULT false NOT NULL,
	"override_until" date,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "special_event" (
	"id" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"boost" integer DEFAULT 0 NOT NULL,
	"own" jsonb,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "special_event_date" ADD CONSTRAINT "special_event_date_updated_by_admin_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "special_event_setting" ADD CONSTRAINT "special_event_setting_updated_by_admin_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "special_event" ADD CONSTRAINT "special_event_updated_by_admin_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."admin_user"("id") ON DELETE set null ON UPDATE no action;