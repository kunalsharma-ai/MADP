-- Digital Library Management: who may see the library and who may change it. Everybody else gets it section by section.
UPDATE "admin_role" r SET "permissions" = r."permissions" || g.add
  FROM (VALUES
    ('super_admin', ARRAY['library.read','library.manage']::text[]),
    ('brand_admin', ARRAY['library.read']::text[])
  ) AS g(key, add)
  WHERE r."system" AND r."key" = g.key AND NOT ('library.read' = ANY(r."permissions"));
