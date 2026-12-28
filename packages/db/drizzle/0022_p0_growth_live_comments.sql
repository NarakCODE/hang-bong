ALTER TABLE "planned_posts"
  ADD COLUMN IF NOT EXISTS "tracking_token" text,
  ADD COLUMN IF NOT EXISTS "external_post_id" text;
--> statement-breakpoint
UPDATE "planned_posts"
SET "tracking_token" = left(replace(gen_random_uuid()::text, '-', ''), 16)
WHERE "tracking_token" IS NULL;
--> statement-breakpoint
ALTER TABLE "planned_posts"
  ALTER COLUMN "tracking_token" SET NOT NULL,
  ALTER COLUMN "tracking_token" SET DEFAULT left(replace(gen_random_uuid()::text, '-', ''), 16);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "planned_posts_store_tracking_token_uidx"
  ON "planned_posts" ("store_id", "tracking_token");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_posts_store_external_post_idx"
  ON "planned_posts" ("store_id", "external_post_id")
  WHERE "external_post_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "planned_post_visits" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "planned_post_id" uuid NOT NULL REFERENCES "planned_posts"("id") ON DELETE CASCADE,
  "visitor_key" text NOT NULL,
  "customer_id" uuid REFERENCES "customers"("id") ON DELETE SET NULL,
  "network" text NOT NULL,
  "first_visited_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_visited_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "planned_post_visits_post_visitor_uidx"
  ON "planned_post_visits" ("planned_post_id", "visitor_key");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_post_visits_store_post_idx"
  ON "planned_post_visits" ("store_id", "planned_post_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "planned_post_visits_store_customer_idx"
  ON "planned_post_visits" ("store_id", "customer_id", "last_visited_at" DESC)
  WHERE "customer_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "planned_post_id" uuid REFERENCES "planned_posts"("id") ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_store_planned_post_idx"
  ON "orders" ("store_id", "planned_post_id")
  WHERE "planned_post_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "live_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "platform" text NOT NULL,
  "external_video_id" text,
  "status" text DEFAULT 'active' NOT NULL,
  "reservation_ttl_minutes" integer DEFAULT 15 NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "ended_at" timestamp with time zone,
  "created_by" uuid REFERENCES "users"("id") ON DELETE SET NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "live_sessions_store_status_started_idx"
  ON "live_sessions" ("store_id", "status", "started_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "live_sessions_store_video_idx"
  ON "live_sessions" ("store_id", "external_video_id")
  WHERE "external_video_id" IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "order_drafts"
  ALTER COLUMN "conversation_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "order_drafts"
  ADD COLUMN IF NOT EXISTS "planned_post_id" uuid REFERENCES "planned_posts"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "live_session_id" uuid REFERENCES "live_sessions"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "external_user_id" text;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_drafts_store_id_id_uq'
  ) THEN
    ALTER TABLE "order_drafts"
      ADD CONSTRAINT "order_drafts_store_id_id_uq" UNIQUE ("store_id", "id");
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_drafts_store_planned_post_idx"
  ON "order_drafts" ("store_id", "planned_post_id")
  WHERE "planned_post_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_drafts_store_live_buyer_idx"
  ON "order_drafts" ("store_id", "live_session_id", "external_user_id")
  WHERE "live_session_id" IS NOT NULL AND "status" = 'draft';
--> statement-breakpoint
ALTER TABLE "stock_reservations"
  ALTER COLUMN "order_id" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "stock_reservations"
  ADD COLUMN IF NOT EXISTS "order_draft_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_res_order_draft_store_fk'
  ) THEN
    ALTER TABLE "stock_reservations"
      ADD CONSTRAINT "stock_res_order_draft_store_fk"
      FOREIGN KEY ("store_id", "order_draft_id")
      REFERENCES "order_drafts"("store_id", "id") ON DELETE CASCADE;
  END IF;
END
$$;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_reservations_target_check'
  ) THEN
    ALTER TABLE "stock_reservations"
      ADD CONSTRAINT "stock_reservations_target_check"
      CHECK ("order_id" IS NOT NULL OR "order_draft_id" IS NOT NULL);
  END IF;
END
$$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stock_reservations_store_draft_idx"
  ON "stock_reservations" ("store_id", "order_draft_id")
  WHERE "order_draft_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "live_comment_captures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE CASCADE,
  "live_session_id" uuid REFERENCES "live_sessions"("id") ON DELETE SET NULL,
  "provider" text NOT NULL,
  "external_post_id" text,
  "external_comment_id" text NOT NULL,
  "external_user_id" text NOT NULL,
  "buyer_name" text NOT NULL,
  "comment_text" text NOT NULL,
  "status" text NOT NULL,
  "matched_items_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "order_draft_id" uuid REFERENCES "order_drafts"("id") ON DELETE SET NULL,
  "phone_hidden" boolean DEFAULT false NOT NULL,
  "replied_at" timestamp with time zone,
  "reply_text" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "live_comment_captures_store_provider_comment_uidx"
  ON "live_comment_captures" ("store_id", "provider", "external_comment_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "live_comment_captures_store_session_created_idx"
  ON "live_comment_captures" ("store_id", "live_session_id", "created_at" DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "live_comment_captures_store_status_created_idx"
  ON "live_comment_captures" ("store_id", "status", "created_at" DESC);
