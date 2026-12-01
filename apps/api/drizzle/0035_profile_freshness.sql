CREATE TABLE "freshness_goal" (
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"metric" text NOT NULL,
	"target" smallint NOT NULL,
	"set_by" uuid,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "freshness_goal_data_mode_panel_metric_pk" PRIMARY KEY("data_mode","panel","metric")
);
--> statement-breakpoint
CREATE TABLE "freshness_offer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"topic" text,
	"points" integer NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_by" uuid,
	"decided_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "freshness_rule" (
	"data_mode" "data_mode" NOT NULL,
	"panel" text DEFAULT '*' NOT NULL,
	"topic" text NOT NULL,
	"max_age_days" integer NOT NULL,
	"set_by" uuid,
	"set_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "freshness_rule_data_mode_panel_topic_pk" PRIMARY KEY("data_mode","panel","topic")
);
--> statement-breakpoint
CREATE TABLE "freshness_snapshot" (
	"data_mode" "data_mode" NOT NULL,
	"panel" text NOT NULL,
	"day" date NOT NULL,
	"active" integer NOT NULL,
	"with_answers" integer NOT NULL,
	"due" integer NOT NULL,
	"health" smallint NOT NULL,
	"taken_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "freshness_snapshot_data_mode_panel_day_pk" PRIMARY KEY("data_mode","panel","day")
);
