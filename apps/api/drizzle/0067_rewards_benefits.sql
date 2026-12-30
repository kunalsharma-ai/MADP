-- Rewards & Benefits: who may see it and who may change it. Everybody else gets it section by section.
UPDATE "admin_role" r SET "permissions" = r."permissions" || g.add
  FROM (VALUES
    ('super_admin', ARRAY['benefits.read','benefits.manage']::text[]),
    ('brand_admin', ARRAY['benefits.read']::text[])
  ) AS g(key, add)
  WHERE r."system" AND r."key" = g.key AND NOT ('benefits.read' = ANY(r."permissions"));
