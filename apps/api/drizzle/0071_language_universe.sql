-- Language Universe: who may see the courses and who may change them. Everybody else gets it section by section.
UPDATE "admin_role" r SET "permissions" = r."permissions" || g.add
  FROM (VALUES
    ('super_admin', ARRAY['languages.read','languages.manage']::text[]),
    ('brand_admin', ARRAY['languages.read']::text[])
  ) AS g(key, add)
  WHERE r."system" AND r."key" = g.key AND NOT ('languages.read' = ANY(r."permissions"));
