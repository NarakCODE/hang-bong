ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;--> statement-breakpoint
DROP INDEX IF EXISTS "stores_slug_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stores_slug_active_uidx"
  ON "stores" USING btree ("slug")
  WHERE ("deleted_at" IS NULL);
