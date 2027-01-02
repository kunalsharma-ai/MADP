-- Students is a section of its own. The ready-made managers get it in full, as in section-roles.ts.
UPDATE "admin_role" SET "access" = jsonb_set("access", '{sections,students}', '["view","edit","manage","export"]'::jsonb)
  WHERE "key" IN ('operations_manager', 't2o_manager', 'mho_manager', 'mfr_manager')
    AND jsonb_typeof("access"->'sections') = 'object' AND NOT ("access"->'sections' ? 'students');--> statement-breakpoint
-- Everybody else who sees Members sees (and downloads) the same people here. Changing the questions has to be ticked.
UPDATE "admin_role" SET "access" = jsonb_set(jsonb_set("access", '{sections,students}',
    (SELECT COALESCE(jsonb_agg(a), '[]'::jsonb) FROM jsonb_array_elements("access"->'sections'->'members') a WHERE a IN ('"view"', '"export"'))),
    '{locked}', CASE WHEN "access"->'locked' ? 'members' THEN ("access"->'locked') || '["students"]'::jsonb
      ELSE COALESCE("access"->'locked', '[]'::jsonb) END)
  WHERE jsonb_typeof("access"->'sections'->'members') = 'array' AND NOT ("access"->'sections' ? 'students');--> statement-breakpoint
UPDATE "admin_user" SET "access" = jsonb_set(jsonb_set("access", '{sections,students}',
    (SELECT COALESCE(jsonb_agg(a), '[]'::jsonb) FROM jsonb_array_elements("access"->'sections'->'members') a WHERE a IN ('"view"', '"export"'))),
    '{locked}', CASE WHEN "access"->'locked' ? 'members' THEN ("access"->'locked') || '["students"]'::jsonb
      ELSE COALESCE("access"->'locked', '[]'::jsonb) END)
  WHERE jsonb_typeof("access"->'sections'->'members') = 'array' AND NOT ("access"->'sections' ? 'students');
