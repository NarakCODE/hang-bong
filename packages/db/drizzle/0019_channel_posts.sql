CREATE TABLE IF NOT EXISTS "channel_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "product_id" uuid REFERENCES "products"("id") ON DELETE SET NULL,
  "product_name" text NOT NULL,
  "product_name_km" text DEFAULT '' NOT NULL,
  "token" text NOT NULL,
  "chat_id" text NOT NULL,
  "message_id" bigint NOT NULL,
  "posted_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_posts_token_uidx"
  ON "channel_posts" ("token");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_posts_store_message_uidx"
  ON "channel_posts" ("store_id", "chat_id", "message_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_posts_store_posted_idx"
  ON "channel_posts" ("store_id", "posted_at" DESC, "id" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_posts_product_idx"
  ON "channel_posts" ("product_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channel_post_visits" (
  "post_id" uuid NOT NULL REFERENCES "channel_posts"("id") ON DELETE CASCADE,
  "customer_id" uuid NOT NULL REFERENCES "customers"("id") ON DELETE CASCADE,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "first_visited_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_visited_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "channel_post_visits_pk" PRIMARY KEY ("post_id", "customer_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_post_visits_customer_last_idx"
  ON "channel_post_visits" ("store_id", "customer_id", "last_visited_at" DESC);
--> statement-breakpoint
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "channel_post_id" uuid REFERENCES "channel_posts"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_channel_post_idx"
  ON "orders" ("channel_post_id")
  WHERE "channel_post_id" IS NOT NULL;
--> statement-breakpoint
INSERT INTO "channel_posts" (
  "store_id", "product_id", "product_name", "product_name_km",
  "token", "chat_id", "message_id", "posted_at"
)
SELECT
  p."store_id", p."id", p."name", p."name_km",
  left(replace(gen_random_uuid()::text, '-', ''), 16),
  p."telegram_channel_chat_id",
  p."telegram_channel_message_id",
  COALESCE(p."telegram_channel_posted_at", p."updated_at")
FROM "products" p
WHERE p."telegram_channel_chat_id" IS NOT NULL
  AND p."telegram_channel_message_id" IS NOT NULL
ON CONFLICT DO NOTHING;
