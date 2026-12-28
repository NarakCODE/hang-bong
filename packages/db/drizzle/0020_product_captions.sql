CREATE TABLE IF NOT EXISTS "product_caption_drafts" (
  "product_id" uuid PRIMARY KEY NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "caption" text NOT NULL,
  "goal" text NOT NULL,
  "language" text NOT NULL,
  "tone" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "product_caption_drafts_store_idx"
  ON "product_caption_drafts" ("store_id");
--> statement-breakpoint
ALTER TABLE "channel_posts"
  ADD COLUMN IF NOT EXISTS "caption" text;
--> statement-breakpoint
ALTER TABLE "channel_posts"
  ADD COLUMN IF NOT EXISTS "caption_goal" text;
