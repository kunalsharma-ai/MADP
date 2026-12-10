-- Read every member once more through the normal changes sync, so the marketing opt-in (MFR's true/false and T2O's
-- agreement tick, 2026-12-10) reaches the consent ledger for members who have not changed since. A members
-- checkpoint with no cursor makes the next sync start from the beginning of the feed (ingestion.service readFeed).
UPDATE "sync_checkpoint" SET "cursor" = NULL, "updated_at" = now() WHERE "stream" = 'changes.members';
