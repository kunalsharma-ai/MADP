ALTER TABLE "admin_user" ADD COLUMN "is_primary" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "admin_user_primary_uq" ON "admin_user" USING btree ("is_primary") WHERE "admin_user"."is_primary";--> statement-breakpoint
-- The existing login becomes the Primary Super Admin (Kunal, 29 Dec 2026): the oldest active Super Admin of every brand.
UPDATE "admin_user" SET "is_primary" = true WHERE "id" = (
  SELECT u."id" FROM "admin_user" u
  JOIN "admin_role_grant" g ON g."admin_id" = u."id"
  WHERE g."role_key" = 'super_admin' AND coalesce(cardinality(g."brands"), 0) = 0 AND u."is_active"
  ORDER BY u."created_at", u."id" LIMIT 1
);
