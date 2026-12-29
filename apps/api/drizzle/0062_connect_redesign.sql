-- SampConnect has no Publish, Vibe, Live and Communities any more (Kunal, 29 Dec 2026). Data only: rights that opened
-- nothing else, sections that are gone, and the line about news in the notice.
UPDATE "admin_role" SET "permissions" = array_remove("permissions", 'connect.publish')
  WHERE 'connect.publish' = ANY("permissions");--> statement-breakpoint
UPDATE "admin_role" SET "access" = jsonb_set("access", '{sections,connect}', ("access" #> '{sections,connect}') - 'create' - 'edit')
  WHERE jsonb_typeof("access" #> '{sections,connect}') = 'array';--> statement-breakpoint
UPDATE "admin_role" SET "access" = jsonb_set("access", '{sections,sampconnect}', ("access" #> '{sections,sampconnect}') - 'manage')
  WHERE jsonb_typeof("access" #> '{sections,sampconnect}') = 'array';--> statement-breakpoint
UPDATE "admin_user" SET "access" = jsonb_set("access", '{sections,connect}', ("access" #> '{sections,connect}') - 'create' - 'edit')
  WHERE jsonb_typeof("access" #> '{sections,connect}') = 'array';--> statement-breakpoint
UPDATE "admin_user" SET "access" = jsonb_set("access", '{sections,sampconnect}', ("access" #> '{sections,sampconnect}') - 'manage')
  WHERE jsonb_typeof("access" #> '{sections,sampconnect}') = 'array';--> statement-breakpoint
UPDATE "connect_segment" SET "sections_off" = ARRAY(
    SELECT x FROM unnest("sections_off") WITH ORDINALITY AS u(x, n)
    WHERE x NOT IN ('live', 'vibe', 'publish', 'communities') ORDER BY n)
  WHERE "sections_off" && ARRAY['live', 'vibe', 'publish', 'communities'];--> statement-breakpoint
UPDATE "connect_panel" SET "notice_message" = replace("notice_message", 'play games and follow our news', 'play games and learn something new')
  WHERE "notice_message" LIKE '%play games and follow our news%';
