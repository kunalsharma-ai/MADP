-- MyFrequentRewards keeps its teens on category "b2c-minor" (api/app/teen/service.js TEEN_CATEGORY), next to the older
-- "minor". Only "minor" had a segment rule, so synced b2c-minor teens joined no segment: not Teens, and without the
-- minor flag (Kunal, 2 Dec 2026: MFR teens did not show in MADP while T2O's did). Same rules as "minor".
INSERT INTO "segment_rule" (panel, source_value, segment, minor, evidence) VALUES
  ('mfr', 'b2c-minor', 'consumer', true, 'TEEN_CATEGORY "b2c-minor" (api/app/teen/service.js)'),
  ('mfr', 'b2c-minor', 'teen', true, 'Teens segment (Kunal, 26 Nov 2026); MFR teens are b2c-minor')
ON CONFLICT DO NOTHING;--> statement-breakpoint
-- Teens synced before this rule existed join their segments now, as the next sync would.
INSERT INTO "category_membership" (data_mode, master_person_id, category, panel, basis, is_minor)
  SELECT si.data_mode, si.master_person_id, r.segment, si.panel, 'source_category:' || si.source_category, true
  FROM "source_identity" si
  JOIN "segment_rule" r ON r.panel = si.panel AND r.source_value = lower(trim(si.source_category)) AND r.status = 'active'
  WHERE si.panel = 'mfr' AND lower(trim(si.source_category)) = 'b2c-minor'
ON CONFLICT DO NOTHING;
