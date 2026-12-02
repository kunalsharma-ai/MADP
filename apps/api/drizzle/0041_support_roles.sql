-- Custom SQL migration.
-- Automated support: the Support Lead role and the two new permissions on the built-in roles
-- (matches src/auth/permissions.ts DEFAULT_ROLES), and the default switches (all ON).
INSERT INTO "admin_role" ("key", "name", "description", "permissions", "system") VALUES
  ('support_lead', 'Support Lead', 'Automated support: tickets, intents, keywords, rules, templates, FAQ, intent switches, reports and the weekly review.', ARRAY['dashboard.read', 'members.read', 'support.read', 'support.reply', 'support.manage', 'members.resend_email', 'communications.read', 'reports.read']::text[], true)
  ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
UPDATE "admin_role" SET "permissions" = "permissions" || ARRAY['support.manage', 'support.automation']::text[]
  WHERE "system" AND "key" = 'super_admin' AND NOT ('support.manage' = ANY("permissions"));--> statement-breakpoint
UPDATE "admin_role" SET "permissions" = "permissions" || ARRAY['support.manage']::text[]
  WHERE "system" AND "key" = 'brand_admin' AND NOT ('support.manage' = ANY("permissions"));--> statement-breakpoint
INSERT INTO "support_automation_setting" ("scope", "panel", "intent_code", "reason") VALUES
  ('global', '', '', 'Default: automation on'),
  ('panel', 't2o', '', 'Default: automation on'),
  ('panel', 'mfr', '', 'Default: automation on'),
  ('panel', 'mho', '', 'Default: automation on')
  ON CONFLICT DO NOTHING;
