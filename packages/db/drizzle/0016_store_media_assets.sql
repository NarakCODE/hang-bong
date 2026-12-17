CREATE TABLE IF NOT EXISTS "store_media_assets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "object_key" text NOT NULL,
  "filename" text DEFAULT '' NOT NULL,
  "alt_text" text DEFAULT '' NOT NULL,
  "source" text DEFAULT 'product' NOT NULL,
  "mime_type" text DEFAULT 'image/jpeg' NOT NULL,
  "byte_size" integer DEFAULT 0 NOT NULL,
  "width" integer DEFAULT 1 NOT NULL,
  "height" integer DEFAULT 1 NOT NULL,
  "sha256" text,
  "uploaded_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "store_media_assets_size_check" CHECK ("byte_size" >= 0 AND "width" >= 1 AND "height" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "store_media_assets_store_key_uidx"
  ON "store_media_assets" ("store_id", "object_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "store_media_assets_store_created_idx"
  ON "store_media_assets" ("store_id", "created_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "store_media_assets_store_sha256_idx"
  ON "store_media_assets" ("store_id", "sha256")
  WHERE "sha256" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "subscription_plans"
  ADD COLUMN IF NOT EXISTS "max_media_storage_mb" integer DEFAULT 50 NOT NULL;
--> statement-breakpoint
ALTER TABLE "subscription_plans"
  ADD COLUMN IF NOT EXISTS "max_media_assets" integer DEFAULT 150 NOT NULL;
--> statement-breakpoint
UPDATE "subscription_plans"
SET
  "max_media_storage_mb" = CASE "code"
    WHEN 'free' THEN 50
    WHEN 'starter' THEN 500
    WHEN 'growth' THEN 2048
    WHEN 'pro' THEN 10240
    ELSE "max_media_storage_mb"
  END,
  "max_media_assets" = CASE "code"
    WHEN 'free' THEN 150
    WHEN 'starter' THEN 1500
    WHEN 'growth' THEN 6000
    WHEN 'pro' THEN 25000
    ELSE "max_media_assets"
  END;
--> statement-breakpoint
WITH raw_product_media AS (
  SELECT
    p.store_id,
    p.image_url AS raw_url,
    p.name AS product_name,
    p.created_at
  FROM "products" p
  WHERE p.image_url IS NOT NULL AND length(trim(p.image_url)) > 0
  UNION ALL
  SELECT
    p.store_id,
    elem AS raw_url,
    p.name AS product_name,
    p.created_at
  FROM "products" p
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(p.gallery_urls_json) = 'array' THEN p.gallery_urls_json
      ELSE '[]'::jsonb
    END
  ) AS elem
  WHERE length(trim(elem)) > 0
),
extracted AS (
  SELECT
    store_id,
    (regexp_match(raw_url, '(stores/' || store_id::text || '/[^?#]+)'))[1] AS object_key,
    MIN(product_name) AS product_name,
    MIN(created_at) AS created_at
  FROM raw_product_media
  GROUP BY store_id, (regexp_match(raw_url, '(stores/' || store_id::text || '/[^?#]+)'))[1]
)
INSERT INTO "store_media_assets" (
  "store_id",
  "object_key",
  "filename",
  "alt_text",
  "source",
  "mime_type",
  "byte_size",
  "width",
  "height",
  "created_at"
)
SELECT
  e.store_id,
  e.object_key,
  COALESCE(NULLIF(substring(e.object_key FROM '[^/]+$'), ''), 'image.jpg'),
  left(COALESCE(e.product_name, ''), 160),
  'product',
  CASE
    WHEN lower(e.object_key) LIKE '%.png' THEN 'image/png'
    WHEN lower(e.object_key) LIKE '%.webp' THEN 'image/webp'
    ELSE 'image/jpeg'
  END,
  0,
  1,
  1,
  COALESCE(e.created_at, now())
FROM extracted e
WHERE e.object_key IS NOT NULL
  AND position('..' IN e.object_key) = 0
  AND lower(e.object_key) NOT LIKE '%private/%'
ON CONFLICT ("store_id", "object_key") DO NOTHING;
