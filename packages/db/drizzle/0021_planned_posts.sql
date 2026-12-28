CREATE TABLE IF NOT EXISTS "planned_posts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "network" text NOT NULL,
  "caption" text NOT NULL,
  "caption_goal" text,
  "status" text DEFAULT 'scheduled' NOT NULL,
  "problem" text,
  "scheduled_at" timestamp with time zone NOT NULL,
  "published_at" timestamp with time zone,
  "claimed_at" timestamp with time zone,
  "attempts" integer DEFAULT 0 NOT NULL,
  "channel_post_id" uuid REFERENCES "channel_posts"("id") ON DELETE SET NULL,
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_posts_store_scheduled_idx"
  ON "planned_posts" ("store_id", "scheduled_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_posts_due_idx"
  ON "planned_posts" ("scheduled_at")
  WHERE "status" IN ('scheduled', 'publishing');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_posts_product_idx"
  ON "planned_posts" ("product_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_posts_channel_post_idx"
  ON "planned_posts" ("channel_post_id");
