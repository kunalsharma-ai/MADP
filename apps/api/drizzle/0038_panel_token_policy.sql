ALTER TABLE "panel_connection" ADD COLUMN "token_policy" jsonb;--> statement-breakpoint
ALTER TABLE "panel_connection" ADD COLUMN "token_renewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "panel_connection" ADD COLUMN "token_renew_ok" boolean;--> statement-breakpoint
ALTER TABLE "panel_connection" ADD COLUMN "token_renew_message" text;--> statement-breakpoint
ALTER TABLE "panel_connection" ADD COLUMN "token_renew_auto" boolean;