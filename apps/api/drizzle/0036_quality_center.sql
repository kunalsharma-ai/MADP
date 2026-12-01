CREATE TABLE "quality_fix" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"kind" text NOT NULL,
	"affected" integer NOT NULL,
	"applied" integer,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "quality_goal" (
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"metric" text NOT NULL,
	"target" smallint NOT NULL,
	"set_by" uuid,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quality_goal_data_mode_panel_metric_pk" PRIMARY KEY("data_mode","panel","metric")
);
--> statement-breakpoint
CREATE TABLE "quality_rule" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text DEFAULT '*' NOT NULL,
	"check" text NOT NULL,
	"points" smallint NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "quality_snapshot" (
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"day" date NOT NULL,
	"members" integer NOT NULL,
	"score" smallint NOT NULL,
	"flagged" integer NOT NULL,
	"email_verified" integer NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quality_snapshot_data_mode_panel_day_pk" PRIMARY KEY("data_mode","panel","day")
);
