-- Migration 0010: Growth & Omnichannel Suite
-- Additive, idempotent migration on top of 0009_customer_labels_and_broadcasts.sql

ALTER TABLE "stores"
  ADD COLUMN IF NOT EXISTS "growth_config_json" jsonb NOT NULL DEFAULT '{
    "autoPrint80mmOnPaid": false,
    "unpaidReminder": {
      "enabled": false,
      "delayMinutes": 30,
      "messageTemplate": "Hi {{name}}, your order {{orderNumber}} ({{total}}) is still awaiting payment. Complete your payment before it expires."
    },
    "liveCommentCapture": {
      "enabled": false,
      "autoHidePhoneComments": true,
      "autoReplyOnComment": true,
      "sendPrivateDm": true,
      "replyTemplate": "Got your order {{itemsSummary}}! Tap the link below to confirm quantity and pay quickly."
    },
    "securityAlerts": {
      "notifyOnLogin": false
    },
    "keywordRules": []
  }'::jsonb;

ALTER TABLE "product_variants"
  ADD COLUMN IF NOT EXISTS "barcode" text,
  ADD COLUMN IF NOT EXISTS "live_code" text;

CREATE INDEX IF NOT EXISTS "product_variants_store_barcode_idx"
  ON "product_variants" ("store_id", "barcode")
  WHERE "barcode" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "product_variants_store_live_code_idx"
  ON "product_variants" ("store_id", "live_code")
  WHERE "live_code" IS NOT NULL;

ALTER TABLE "customer_broadcasts"
  ADD COLUMN IF NOT EXISTS "attachment_object_key" text,
  ADD COLUMN IF NOT EXISTS "scheduled_at" timestamp with time zone;

CREATE INDEX IF NOT EXISTS "customer_broadcasts_scheduled_due_idx"
  ON "customer_broadcasts" ("status", "scheduled_at")
  WHERE "status" = 'scheduled';

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "tracking_token" text NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', ''),
  ADD COLUMN IF NOT EXISTS "reminder_sent_at" timestamp with time zone;

CREATE UNIQUE INDEX IF NOT EXISTS "orders_tracking_token_uidx"
  ON "orders" ("tracking_token");

CREATE INDEX IF NOT EXISTS "orders_unpaid_reminder_due_idx"
  ON "orders" ("store_id", "payment_status", "reminder_sent_at", "created_at")
  WHERE "payment_status" IN ('unpaid', 'awaiting_verification') AND "reminder_sent_at" IS NULL;

CREATE TABLE IF NOT EXISTS "store_webhooks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE restrict,
  "name" text NOT NULL,
  "url" text NOT NULL,
  "events_json" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "signing_secret_encrypted" text NOT NULL,
  "secret_hint" text NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "last_delivered_at" timestamp with time zone,
  "last_status_code" integer,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "store_webhooks_store_enabled_idx"
  ON "store_webhooks" ("store_id", "enabled");

CREATE TABLE IF NOT EXISTS "store_webhook_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE restrict,
  "webhook_id" uuid NOT NULL REFERENCES "store_webhooks"("id") ON DELETE cascade,
  "event_type" text NOT NULL,
  "payload_json" jsonb NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "attempts" integer NOT NULL DEFAULT 0,
  "response_status" integer,
  "error_message" text,
  "delivered_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "store_webhook_deliveries_webhook_created_idx"
  ON "store_webhook_deliveries" ("webhook_id", "created_at" DESC);
