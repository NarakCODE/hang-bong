ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "location_json" jsonb;--> statement-breakpoint
ALTER TABLE "delivery_zones" ADD COLUMN IF NOT EXISTS "coverage_json" jsonb;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_location_json" jsonb;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stores_location_province_idx" ON "stores" (((location_json->>'provinceCode'))) WHERE deleted_at IS NULL AND location_json IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_zones_coverage_gin_idx" ON "delivery_zones" USING gin ("coverage_json") WHERE archived_at IS NULL AND coverage_json IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_store_location_province_idx" ON "orders" ("store_id", ((delivery_location_json->>'provinceCode'))) WHERE delivery_location_json IS NOT NULL;
