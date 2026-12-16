ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_status" "store_subscription_status" DEFAULT 'active' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."subscription_alert_milestone" AS ENUM('7d', '3d', '1d', 'past_due', 'expired', 'manual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."subscription_alert_channel" AS ENUM('email', 'telegram', 'in_app');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."subscription_alert_delivery_status" AS ENUM('pending', 'sent', 'failed', 'skipped');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription_alert_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE RESTRICT,
	"period_key" text NOT NULL,
	"milestone" "subscription_alert_milestone" NOT NULL,
	"channel" "subscription_alert_channel" NOT NULL,
	"recipient" text NOT NULL,
	"status" "subscription_alert_delivery_status" DEFAULT 'pending' NOT NULL,
	"provider_message_id" text,
	"error_message" text,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"triggered_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "subscription_alert_deliveries_dedupe_uidx" ON "subscription_alert_deliveries" ("store_id", "period_key", "milestone", "channel", "recipient");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_alert_deliveries_store_created_idx" ON "subscription_alert_deliveries" ("store_id", "created_at" DESC);
