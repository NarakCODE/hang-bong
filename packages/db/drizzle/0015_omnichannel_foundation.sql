DO $$ BEGIN
  CREATE TYPE "public"."channel_provider" AS ENUM('telegram', 'messenger', 'instagram', 'whatsapp');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."channel_connection_status" AS ENUM('pending', 'active', 'degraded', 'reauth_required', 'disconnected');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."inbound_event_status" AS ENUM('pending', 'processing', 'processed', 'failed', 'quarantined');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."message_outbox_state" AS ENUM('pending', 'processing', 'sent', 'failed', 'unknown', 'blocked', 'dead_letter');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
ALTER TYPE "public"."conversation_channel" ADD VALUE IF NOT EXISTS 'messenger';--> statement-breakpoint
ALTER TYPE "public"."conversation_channel" ADD VALUE IF NOT EXISTS 'instagram';--> statement-breakpoint
ALTER TYPE "public"."conversation_channel" ADD VALUE IF NOT EXISTS 'whatsapp';--> statement-breakpoint
ALTER TYPE "public"."message_delivery_status" ADD VALUE IF NOT EXISTS 'sending';--> statement-breakpoint
ALTER TYPE "public"."message_delivery_status" ADD VALUE IF NOT EXISTS 'delivered';--> statement-breakpoint
ALTER TYPE "public"."message_delivery_status" ADD VALUE IF NOT EXISTS 'read';--> statement-breakpoint
ALTER TYPE "public"."message_delivery_status" ADD VALUE IF NOT EXISTS 'unknown';--> statement-breakpoint
ALTER TYPE "public"."message_delivery_status" ADD VALUE IF NOT EXISTS 'blocked';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channel_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"provider" "channel_provider" NOT NULL,
	"external_account_id" text NOT NULL,
	"display_name" text,
	"handle" text,
	"status" "channel_connection_status" DEFAULT 'pending' NOT NULL,
	"capabilities_version" integer DEFAULT 1 NOT NULL,
	"webhook_secret_hash" text,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_webhook_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"last_error_code" text,
	"last_error_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channel_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"encrypted_token" text NOT NULL,
	"encrypted_refresh_token" text,
	"key_version" integer DEFAULT 1 NOT NULL,
	"scopes" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"token_expires_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "channel_contacts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"external_user_id" text NOT NULL,
	"display_name" text,
	"username" text,
	"avatar_url" text,
	"locale" text,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_interaction_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "inbound_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider" "channel_provider" NOT NULL,
	"event_type" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "inbound_event_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"locked_by" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"provider_event_at" timestamp with time zone,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"provider" "channel_provider" NOT NULL,
	"state" "message_outbox_state" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 8 NOT NULL,
	"lease_until" timestamp with time zone,
	"locked_by" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error_code" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "customers" ALTER COLUMN "telegram_user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ALTER COLUMN "external_chat_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "connection_id" uuid;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "contact_id" uuid;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "external_thread_id" text;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "last_inbound_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "policy_window_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "connection_id" uuid;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "client_idempotency_key" text;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "provider_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "provider_delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "provider_read_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "normalized_error_code" text;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD COLUMN IF NOT EXISTS "provider_media_id" text;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD COLUMN IF NOT EXISTS "processing_state" text DEFAULT 'ready' NOT NULL;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN IF NOT EXISTS "lease_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN IF NOT EXISTS "locked_by" text;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD COLUMN IF NOT EXISTS "next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customers_id_store_uidx" ON "customers" USING btree ("id", "store_id");--> statement-breakpoint
DROP INDEX IF EXISTS "customers_store_telegram_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customers_store_telegram_uidx" ON "customers" USING btree ("store_id", "telegram_user_id") WHERE "customers"."telegram_user_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_connections_id_store_uidx" ON "channel_connections" USING btree ("id", "store_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_connections_active_provider_account_uidx" ON "channel_connections" USING btree ("provider", "external_account_id") WHERE "channel_connections"."status" <> 'disconnected' AND "channel_connections"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_connections_store_provider_status_idx" ON "channel_connections" USING btree ("store_id", "provider", "status");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_credentials_connection_uidx" ON "channel_credentials" USING btree ("connection_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_credentials_store_idx" ON "channel_credentials" USING btree ("store_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_contacts_id_store_uidx" ON "channel_contacts" USING btree ("id", "store_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "channel_contacts_conn_ext_user_uidx" ON "channel_contacts" USING btree ("connection_id", "external_user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "channel_contacts_store_customer_idx" ON "channel_contacts" USING btree ("store_id", "customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "inbound_events_conn_dedupe_uidx" ON "inbound_events" USING btree ("connection_id", "dedupe_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inbound_events_claim_idx" ON "inbound_events" USING btree ("status", "next_attempt_at", "lease_until") WHERE "inbound_events"."status" IN ('pending', 'failed', 'processing');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inbound_events_store_created_idx" ON "inbound_events" USING btree ("store_id", "created_at" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "message_outbox_message_uidx" ON "message_outbox" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_outbox_claim_idx" ON "message_outbox" USING btree ("provider", "state", "next_attempt_at", "lease_until") WHERE "message_outbox"."state" IN ('pending', 'failed', 'processing');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "message_outbox_store_conv_idx" ON "message_outbox" USING btree ("store_id", "conversation_id", "created_at");--> statement-breakpoint
DROP INDEX IF EXISTS "conversations_store_channel_chat_uidx";--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "conversations_store_channel_chat_uidx" ON "conversations" USING btree ("store_id", "channel", "external_chat_id") WHERE "conversations"."external_chat_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "conversations_conn_thread_uidx" ON "conversations" USING btree ("connection_id", "external_thread_id") WHERE "conversations"."connection_id" IS NOT NULL AND "conversations"."external_thread_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_store_conn_status_idx" ON "conversations" USING btree ("store_id", "channel", "connection_id", "status", "last_message_at" DESC, "id" DESC);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "messages_conv_outbound_client_key_uidx" ON "messages" USING btree ("conversation_id", "client_idempotency_key") WHERE "messages"."direction" = 'outbound' AND "messages"."client_idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "outbox_events_claim_idx" ON "outbox_events" USING btree ("next_attempt_at", "lease_until", "created_at") WHERE "outbox_events"."processed_at" IS NULL;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "channel_credentials" ADD CONSTRAINT "channel_credentials_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "channel_credentials" ADD CONSTRAINT "channel_credentials_conn_store_fk" FOREIGN KEY ("connection_id", "store_id") REFERENCES "public"."channel_connections"("id", "store_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "channel_contacts" ADD CONSTRAINT "channel_contacts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "channel_contacts" ADD CONSTRAINT "channel_contacts_conn_store_fk" FOREIGN KEY ("connection_id", "store_id") REFERENCES "public"."channel_connections"("id", "store_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "channel_contacts" ADD CONSTRAINT "channel_contacts_cust_store_fk" FOREIGN KEY ("customer_id", "store_id") REFERENCES "public"."customers"("id", "store_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "inbound_events" ADD CONSTRAINT "inbound_events_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "inbound_events" ADD CONSTRAINT "inbound_events_conn_store_fk" FOREIGN KEY ("connection_id", "store_id") REFERENCES "public"."channel_connections"("id", "store_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_conn_store_fk" FOREIGN KEY ("connection_id", "store_id") REFERENCES "public"."channel_connections"("id", "store_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_conversation_id_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."conversations"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."messages"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "conversations" ADD CONSTRAINT "conversations_conn_store_fk" FOREIGN KEY ("connection_id", "store_id") REFERENCES "public"."channel_connections"("id", "store_id") ON DELETE SET NULL ("connection_id") ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_store_fk" FOREIGN KEY ("contact_id", "store_id") REFERENCES "public"."channel_contacts"("id", "store_id") ON DELETE SET NULL ("contact_id") ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "messages" ADD CONSTRAINT "messages_conn_store_fk" FOREIGN KEY ("connection_id", "store_id") REFERENCES "public"."channel_connections"("id", "store_id") ON DELETE SET NULL ("connection_id") ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;
