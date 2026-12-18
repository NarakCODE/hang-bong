ALTER TYPE "public"."order_fulfillment_status" ADD VALUE IF NOT EXISTS 'ready_for_pickup' BEFORE 'completed';
--> statement-breakpoint
ALTER TABLE "categories"
  ADD COLUMN IF NOT EXISTS "parent_id" uuid;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "categories"
    ADD CONSTRAINT "categories_parent_store_fk"
    FOREIGN KEY ("store_id", "parent_id")
    REFERENCES "public"."categories" ("store_id", "id")
    ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "categories"
    ADD CONSTRAINT "categories_parent_not_self_check"
    CHECK ("parent_id" IS NULL OR "parent_id" <> "id");
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "categories_store_parent_idx"
  ON "categories" ("store_id", "parent_id");
--> statement-breakpoint
ALTER TABLE "order_items"
  ADD COLUMN IF NOT EXISTS "item_note" text;
--> statement-breakpoint
ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "default_address" text;
--> statement-breakpoint
ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "default_location_json" jsonb;
--> statement-breakpoint
ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "last_review_prompted_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "order_notification_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE RESTRICT,
  "order_id" uuid NOT NULL,
  "status_key" text NOT NULL,
  "channel" text DEFAULT 'telegram' NOT NULL,
  "recipient" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "order_notification_deliveries_order_store_fk"
    FOREIGN KEY ("store_id", "order_id")
    REFERENCES "public"."orders" ("store_id", "id")
    ON DELETE CASCADE
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "order_notification_deliveries_dedupe_uidx"
  ON "order_notification_deliveries" ("order_id", "status_key", "channel");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_notification_deliveries_store_created_idx"
  ON "order_notification_deliveries" ("store_id", "created_at" DESC);
