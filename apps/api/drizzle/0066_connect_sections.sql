-- "SampConnect control" became one section for each of its screens (Kunal, 30 Dec 2026). Whoever had it, by role or by
-- rights of their own, keeps exactly what it gave: the same actions on every part, the same padlock. Reports and the
-- log needed "manage" before, so only those who had it get them.
UPDATE "admin_role" SET "access" = jsonb_set(jsonb_set("access", '{sections}',
    ( SELECT jsonb_object_agg(k, "access"->'sections'->'connect')
        FROM unnest(ARRAY['connect_people','connect_panels','connect_posts','connect_profiles','connect_jobs','connect_games','connect_settings']) AS k )
    || CASE WHEN "access"->'sections'->'connect' ? 'manage'
         THEN '{"connect_reports":["view","manage"],"connect_log":["view"]}'::jsonb ELSE '{}'::jsonb END
    || ("access"->'sections')),
    '{locked}', CASE WHEN "access"->'locked' ? 'connect'
      THEN ("access"->'locked') || '["connect_people","connect_panels","connect_posts","connect_profiles","connect_jobs","connect_games","connect_settings"]'::jsonb
        || CASE WHEN "access"->'sections'->'connect' ? 'manage'
             THEN '["connect_reports","connect_log"]'::jsonb ELSE '[]'::jsonb END
      ELSE COALESCE("access"->'locked', '[]'::jsonb) END)
  WHERE jsonb_typeof("access"->'sections'->'connect') = 'array';--> statement-breakpoint
UPDATE "admin_user" SET "access" = jsonb_set(jsonb_set("access", '{sections}',
    ( SELECT jsonb_object_agg(k, "access"->'sections'->'connect')
        FROM unnest(ARRAY['connect_people','connect_panels','connect_posts','connect_profiles','connect_jobs','connect_games','connect_settings']) AS k )
    || CASE WHEN "access"->'sections'->'connect' ? 'manage'
         THEN '{"connect_reports":["view","manage"],"connect_log":["view"]}'::jsonb ELSE '{}'::jsonb END
    || ("access"->'sections')),
    '{locked}', CASE WHEN "access"->'locked' ? 'connect'
      THEN ("access"->'locked') || '["connect_people","connect_panels","connect_posts","connect_profiles","connect_jobs","connect_games","connect_settings"]'::jsonb
        || CASE WHEN "access"->'sections'->'connect' ? 'manage'
             THEN '["connect_reports","connect_log"]'::jsonb ELSE '[]'::jsonb END
      ELSE COALESCE("access"->'locked', '[]'::jsonb) END)
  WHERE jsonb_typeof("access"->'sections'->'connect') = 'array';
