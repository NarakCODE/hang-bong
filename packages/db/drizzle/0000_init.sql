CREATE TYPE "public"."channel_connection_status" AS ENUM('pending', 'active', 'degraded', 'reauth_required', 'disconnected');--> statement-breakpoint
CREATE TYPE "public"."channel_provider" AS ENUM('telegram', 'messenger', 'instagram', 'whatsapp');--> statement-breakpoint
CREATE TYPE "public"."cod_status" AS ENUM('unpaid', 'collected', 'failed');--> statement-breakpoint
CREATE TYPE "public"."conversation_status" AS ENUM('open', 'pending', 'resolved');--> statement-breakpoint
CREATE TYPE "public"."currency" AS ENUM('USD', 'KHR');--> statement-breakpoint
CREATE TYPE "public"."digital_stock_status" AS ENUM('available', 'reserved', 'delivered', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."fulfillment_type" AS ENUM('physical', 'digital_key', 'service');--> statement-breakpoint
CREATE TYPE "public"."idempotency_status" AS ENUM('in_progress', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."impersonation_mode" AS ENUM('read_only');--> statement-breakpoint
CREATE TYPE "public"."inbound_event_status" AS ENUM('pending', 'processing', 'processed', 'failed', 'quarantined');--> statement-breakpoint
CREATE TYPE "public"."khqr_tier" AS ENUM('tier1', 'tier2');--> statement-breakpoint
CREATE TYPE "public"."kyc_submission_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."message_delivery_status" AS ENUM('pending', 'sending', 'sent', 'delivered', 'read', 'failed', 'unknown', 'blocked');--> statement-breakpoint
CREATE TYPE "public"."message_direction" AS ENUM('inbound', 'outbound', 'system');--> statement-breakpoint
CREATE TYPE "public"."message_outbox_state" AS ENUM('pending', 'processing', 'sent', 'failed', 'unknown', 'blocked', 'dead_letter');--> statement-breakpoint
CREATE TYPE "public"."message_type" AS ENUM('text', 'image', 'product_card', 'payment_request', 'receipt');--> statement-breakpoint
CREATE TYPE "public"."notification_severity" AS ENUM('info', 'success', 'warning', 'critical');--> statement-breakpoint
CREATE TYPE "public"."oauth_provider" AS ENUM('google', 'telegram');--> statement-breakpoint
CREATE TYPE "public"."order_draft_status" AS ENUM('draft', 'confirmed', 'cancelled', 'expired');--> statement-breakpoint
CREATE TYPE "public"."order_fulfillment_status" AS ENUM('pending', 'preparing', 'shipped', 'completed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."order_origin" AS ENUM('telegram', 'storefront', 'inbox', 'pos');--> statement-breakpoint
CREATE TYPE "public"."order_payment_status" AS ENUM('unpaid', 'awaiting_verification', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'failed', 'expired', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."organization_plan" AS ENUM('starter', 'pro', 'multi_branch');--> statement-breakpoint
CREATE TYPE "public"."organization_role" AS ENUM('org_owner', 'org_admin', 'org_member');--> statement-breakpoint
CREATE TYPE "public"."outbox_event_status" AS ENUM('pending', 'processing', 'processed', 'dead_letter');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('khqr_direct', 'aba_payway', 'cod', 'wallet');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('khqr_direct', 'aba_payway', 'cod', 'wallet');--> statement-breakpoint
CREATE TYPE "public"."payment_purpose" AS ENUM('order', 'wallet_topup');--> statement-breakpoint
CREATE TYPE "public"."payment_request_status" AS ENUM('pending', 'verified', 'expired', 'review_required', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'succeeded', 'failed', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."payment_tx_type" AS ENUM('full', 'deposit', 'balance', 'refund');--> statement-breakpoint
CREATE TYPE "public"."payment_verification_source" AS ENUM('provider_verified', 'staff_confirmed');--> statement-breakpoint
CREATE TYPE "public"."payway_enabled_method" AS ENUM('khqr', 'abapay', 'cards', 'cod', 'wallet');--> statement-breakpoint
CREATE TYPE "public"."payway_environment" AS ENUM('sandbox', 'production');--> statement-breakpoint
CREATE TYPE "public"."entitlement_plan" AS ENUM('free', 'starter', 'growth', 'pro');--> statement-breakpoint
CREATE TYPE "public"."platform_role" AS ENUM('user', 'platform_support', 'platform_admin', 'super_admin');--> statement-breakpoint
CREATE TYPE "public"."reservation_status" AS ENUM('active', 'committed', 'released');--> statement-breakpoint
CREATE TYPE "public"."store_role" AS ENUM('owner', 'manager', 'cashier', 'fulfillment', 'catalog_editor');--> statement-breakpoint
CREATE TYPE "public"."store_status" AS ENUM('draft', 'active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."wallet_tx_type" AS ENUM('topup', 'purchase', 'refund', 'adjustment');--> statement-breakpoint
CREATE TABLE "admin_impersonation_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"mode" "impersonation_mode" DEFAULT 'read_only' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_km" text DEFAULT '' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "channel_connections" (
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
	"deleted_at" timestamp with time zone,
	CONSTRAINT "channel_connections_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "channel_contacts" (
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
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "channel_contacts_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "channel_contacts_store_conn_cust_id_uq" UNIQUE("store_id","connection_id","customer_id","id")
);
--> statement-breakpoint
CREATE TABLE "channel_credentials" (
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
);
--> statement-breakpoint
CREATE TABLE "conversation_reads" (
	"store_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"last_read_seq" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversation_reads_store_id_conversation_id_user_id_pk" PRIMARY KEY("store_id","conversation_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"channel" "channel_provider" NOT NULL,
	"connection_id" uuid NOT NULL,
	"contact_id" uuid NOT NULL,
	"external_thread_id" text NOT NULL,
	"last_inbound_at" timestamp with time zone,
	"policy_window_expires_at" timestamp with time zone,
	"status" "conversation_status" DEFAULT 'open' NOT NULL,
	"automation_paused_at" timestamp with time zone,
	"automation_pause_expires_at" timestamp with time zone,
	"automation_paused_by" uuid,
	"last_message_seq" bigint DEFAULT 0 NOT NULL,
	"last_message_preview" text,
	"last_message_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conversations_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "customer_wallets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"currency" "currency" NOT NULL,
	"balance_minor" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_wallets_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "customer_wallets_store_cust_cur_id_uq" UNIQUE("store_id","customer_id","currency","id"),
	CONSTRAINT "customer_wallets_balance_check" CHECK ("customer_wallets"."balance_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"first_name" text,
	"last_name" text,
	"phone" text,
	"avatar_url" text,
	"language_code" text,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customers_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "delivery_zones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_km" text DEFAULT '' NOT NULL,
	"fee_minor" bigint DEFAULT 0 NOT NULL,
	"free_shipping_threshold_minor" bigint,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_zones_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "delivery_zones_fee_check" CHECK ("delivery_zones"."fee_minor" >= 0),
	CONSTRAINT "delivery_zones_threshold_check" CHECK ("delivery_zones"."free_shipping_threshold_minor" IS NULL OR "delivery_zones"."free_shipping_threshold_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "digital_stock_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"payload_encrypted" text NOT NULL,
	"status" "digital_stock_status" DEFAULT 'available' NOT NULL,
	"reserved_order_id" uuid,
	"delivered_order_id" uuid,
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "digital_stock_items_store_var_id_uq" UNIQUE("store_id","variant_id","id")
);
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope_key" text NOT NULL,
	"store_id" uuid,
	"idempotency_key" text NOT NULL,
	"request_hash" text NOT NULL,
	"status" "idempotency_status" DEFAULT 'in_progress' NOT NULL,
	"status_code" integer,
	"content_type" text,
	"response_body" text,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inbound_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"provider" "channel_provider" NOT NULL,
	"event_type" text NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "inbound_event_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"claim_generation" bigint DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"locked_by" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"provider_event_at" timestamp with time zone,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kyc_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"business_type" text NOT NULL,
	"registration_no" text NOT NULL,
	"bakong_account_id" text NOT NULL,
	"bank_name" text NOT NULL,
	"status" "kyc_submission_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"review_note" text,
	"documents_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "message_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"message_id" uuid,
	"object_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"telegram_file_id" text,
	"provider_media_id" text,
	"processing_state" text DEFAULT 'ready' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "message_attachments_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "message_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"message_id" uuid NOT NULL,
	"provider" "channel_provider" NOT NULL,
	"state" "message_outbox_state" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 8 NOT NULL,
	"claim_generation" bigint DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"locked_by" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error_code" text,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigserial NOT NULL,
	"store_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"direction" "message_direction" NOT NULL,
	"type" "message_type" DEFAULT 'text' NOT NULL,
	"body" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sender_user_id" uuid,
	"provider_message_id" text,
	"client_idempotency_key" text,
	"delivery_status" "message_delivery_status" DEFAULT 'sent' NOT NULL,
	"delivery_error" text,
	"normalized_error_code" text,
	"provider_sent_at" timestamp with time zone,
	"provider_delivered_at" timestamp with time zone,
	"provider_read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "messages_store_conv_id_uq" UNIQUE("store_id","conversation_id","id")
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" bigserial NOT NULL,
	"user_id" uuid NOT NULL,
	"store_id" uuid,
	"type" text NOT NULL,
	"severity" "notification_severity" DEFAULT 'info' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"href" text,
	"entity_type" text,
	"entity_id" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"dedupe_key" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oauth_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" "oauth_provider" NOT NULL,
	"provider_account_id" text NOT NULL,
	"email" text,
	"username" text,
	"external_user_id" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "order_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"conversation_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"created_by_user_id" uuid,
	"status" "order_draft_status" DEFAULT 'draft' NOT NULL,
	"currency" "currency" NOT NULL,
	"items_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"delivery_fee_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint NOT NULL,
	"note" text,
	"confirmed_order_id" uuid,
	"confirmed_at" timestamp with time zone,
	"confirmed_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_drafts_totals_check" CHECK ("order_drafts"."subtotal_minor" >= 0 AND "order_drafts"."delivery_fee_minor" >= 0 AND "order_drafts"."total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"product_id" uuid,
	"variant_id" uuid,
	"name" text NOT NULL,
	"variant_title" text NOT NULL,
	"fulfillment_type" "fulfillment_type" NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"line_total_minor" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_items_variant_pair_check" CHECK (("order_items"."product_id" IS NULL) = ("order_items"."variant_id" IS NULL)),
	CONSTRAINT "order_items_qty_check" CHECK ("order_items"."quantity" > 0 AND "order_items"."unit_price_minor" >= 0 AND "order_items"."line_total_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "order_status_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"from_payment_status" "order_payment_status",
	"to_payment_status" "order_payment_status" NOT NULL,
	"from_fulfillment_status" "order_fulfillment_status",
	"to_fulfillment_status" "order_fulfillment_status" NOT NULL,
	"actor_user_id" uuid,
	"reason" text,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"order_number" text NOT NULL,
	"payment_status" "order_payment_status" DEFAULT 'unpaid' NOT NULL,
	"fulfillment_status" "order_fulfillment_status" DEFAULT 'pending' NOT NULL,
	"origin" "order_origin" DEFAULT 'storefront' NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"currency" "currency" NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"delivery_fee_minor" bigint DEFAULT 0 NOT NULL,
	"discount_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint NOT NULL,
	"delivery_zone_id" uuid,
	"exchange_rate_khr" integer DEFAULT 4100 NOT NULL,
	"paid_minor" bigint DEFAULT 0 NOT NULL,
	"refunded_minor" bigint DEFAULT 0 NOT NULL,
	"cod_status" "cod_status",
	"cod_collected_by_user_id" uuid,
	"cod_collected_at" timestamp with time zone,
	"checkout_phone" text,
	"checkout_address" text,
	"checkout_note" text,
	"rejection_reason" text,
	"paid_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orders_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "orders_totals_check" CHECK ("orders"."subtotal_minor" >= 0 AND "orders"."delivery_fee_minor" >= 0 AND "orders"."discount_minor" >= 0 AND "orders"."total_minor" >= 0),
	CONSTRAINT "orders_exchange_rate_check" CHECK ("orders"."exchange_rate_khr" > 0),
	CONSTRAINT "orders_paid_refunded_check" CHECK ("orders"."paid_minor" >= 0 AND "orders"."refunded_minor" >= 0 AND "orders"."refunded_minor" <= "orders"."paid_minor")
);
--> statement-breakpoint
CREATE TABLE "organization_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "organization_role" DEFAULT 'org_member' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"billing_email" text,
	"plan" "organization_plan" DEFAULT 'starter' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"aggregate_type" text NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"dedupe_key" text NOT NULL,
	"payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "outbox_event_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 8 NOT NULL,
	"claim_generation" bigint DEFAULT 0 NOT NULL,
	"lease_until" timestamp with time zone,
	"locked_by" text,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"conversation_id" uuid,
	"customer_id" uuid,
	"order_id" uuid,
	"created_by_user_id" uuid,
	"public_token" text NOT NULL,
	"status" "payment_request_status" DEFAULT 'pending' NOT NULL,
	"amount_minor" bigint NOT NULL,
	"currency" "currency" NOT NULL,
	"settlement_amount_minor" bigint,
	"settlement_currency" "currency",
	"exchange_rate_khr" integer,
	"title" text NOT NULL,
	"note" text,
	"khqr_tier" "khqr_tier" NOT NULL,
	"recipient_bakong_account_id" text NOT NULL,
	"recipient_merchant_name" text NOT NULL,
	"recipient_merchant_city" text NOT NULL,
	"khqr_string" text,
	"khqr_md5" text,
	"khqr_image_url" text,
	"verification_source" "payment_verification_source",
	"provider_tx_ref" text,
	"provider_raw" jsonb,
	"slip_attachment_id" uuid,
	"verified_by_user_id" uuid,
	"verified_at" timestamp with time zone,
	"audit_note" text,
	"receipt_message_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_requests_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "payment_requests_amount_check" CHECK ("payment_requests"."amount_minor" > 0),
	CONSTRAINT "pay_req_settlement_amount_check" CHECK ("payment_requests"."settlement_amount_minor" IS NULL OR "payment_requests"."settlement_amount_minor" > 0),
	CONSTRAINT "pay_req_fx_rate_check" CHECK ("payment_requests"."exchange_rate_khr" IS NULL OR "payment_requests"."exchange_rate_khr" > 0)
);
--> statement-breakpoint
CREATE TABLE "payment_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"order_id" uuid,
	"payment_request_id" uuid,
	"customer_id" uuid,
	"wallet_id" uuid,
	"purpose" "payment_purpose" NOT NULL,
	"method" "payment_method" NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"environment" "payway_environment" DEFAULT 'production' NOT NULL,
	"merchant_account_ref" text,
	"tran_id" text,
	"tx_type" "payment_tx_type" DEFAULT 'full' NOT NULL,
	"parent_transaction_id" uuid,
	"payment_option" text,
	"exchange_rate_khr" integer,
	"callback_payload_json" jsonb,
	"settled_at" timestamp with time zone,
	"checkout_url" text,
	"abapay_deeplink" text,
	"tier" "khqr_tier",
	"amount_minor" bigint NOT NULL,
	"currency" "currency" NOT NULL,
	"settlement_amount_minor" bigint,
	"settlement_currency" "currency",
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"external_ref" text,
	"khqr_md5" text,
	"khqr_string" text,
	"khqr_image_url" text,
	"slip_image_url" text,
	"slip_json" jsonb,
	"raw_json" jsonb,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_transactions_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "payment_tx_amount_check" CHECK ("payment_transactions"."amount_minor" >= 0 AND ("payment_transactions"."settlement_amount_minor" IS NULL OR "payment_transactions"."settlement_amount_minor" >= 0)),
	CONSTRAINT "payment_tx_fx_rate_check" CHECK ("payment_transactions"."exchange_rate_khr" IS NULL OR "payment_transactions"."exchange_rate_khr" > 0)
);
--> statement-breakpoint
CREATE TABLE "platform_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid NOT NULL,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"store_id" uuid,
	"metadata" jsonb NOT NULL,
	"request_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"title" text NOT NULL,
	"sku" text NOT NULL,
	"price_minor" bigint NOT NULL,
	"currency" "currency" NOT NULL,
	"stock_qty" integer DEFAULT 0 NOT NULL,
	"reserved_qty" integer DEFAULT 0 NOT NULL,
	"low_stock_threshold" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "product_variants_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "product_variants_store_product_id_uq" UNIQUE("store_id","product_id","id"),
	CONSTRAINT "product_variants_stock_check" CHECK ("product_variants"."stock_qty" >= 0 AND "product_variants"."reserved_qty" >= 0 AND "product_variants"."reserved_qty" <= "product_variants"."stock_qty"),
	CONSTRAINT "product_variants_price_check" CHECK ("product_variants"."price_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"category_id" uuid,
	"name" text NOT NULL,
	"name_km" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"fulfillment_type" "fulfillment_type" NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"image_url" text,
	"gallery_urls_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"image_label" text DEFAULT '' NOT NULL,
	"telegram_channel_chat_id" text,
	"telegram_channel_message_id" bigint,
	"telegram_channel_has_photo" boolean DEFAULT false NOT NULL,
	"telegram_channel_posted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "products_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE TABLE "quick_replies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"shortcut" text NOT NULL,
	"title" text NOT NULL,
	"body_en" text NOT NULL,
	"body_km" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settlement_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"settlement_date" date NOT NULL,
	"currency" "currency" NOT NULL,
	"payment_method" "payment_method" NOT NULL,
	"gross_minor" bigint DEFAULT 0 NOT NULL,
	"refund_minor" bigint DEFAULT 0 NOT NULL,
	"net_minor" bigint DEFAULT 0 NOT NULL,
	"tx_count" integer DEFAULT 0 NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_adjustment_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"resulting_available" integer NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"actor_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"digital_stock_item_id" uuid,
	"qty" integer NOT NULL,
	"status" "reservation_status" DEFAULT 'active' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_reservations_qty_check" CHECK ("stock_reservations"."qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "store_entitlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"plan" "entitlement_plan" DEFAULT 'free' NOT NULL,
	"max_products" integer DEFAULT 20 NOT NULL,
	"khqr_tier" "khqr_tier" DEFAULT 'tier1' NOT NULL,
	"wallet_enabled" boolean DEFAULT true NOT NULL,
	"overrides_json" jsonb,
	"updated_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" "store_role" NOT NULL,
	"token_hash" text NOT NULL,
	"invited_by_user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "store_role" NOT NULL,
	"telegram_chat_id" bigint,
	"telegram_username" text,
	"receive_order_alerts" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "store_payment_configs" (
	"store_id" uuid PRIMARY KEY NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"environment" "payway_environment" DEFAULT 'sandbox' NOT NULL,
	"merchant_id_encrypted" text,
	"api_key_encrypted" text,
	"rsa_public_key_encrypted" text,
	"enabled_methods" "payway_enabled_method"[] DEFAULT ARRAY['khqr','abapay','cod']::payway_enabled_method[] NOT NULL,
	"usd_to_khr_rate" integer DEFAULT 4100 NOT NULL,
	"allow_deposits" boolean DEFAULT false NOT NULL,
	"default_deposit_percent" integer DEFAULT 30 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_payment_configs_fx_rate_check" CHECK ("store_payment_configs"."usd_to_khr_rate" > 0),
	CONSTRAINT "store_payment_configs_deposit_pct_check" CHECK ("store_payment_configs"."default_deposit_percent" BETWEEN 1 AND 99)
);
--> statement-breakpoint
CREATE TABLE "stores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"location" text,
	"currency" "currency" NOT NULL,
	"status" "store_status" DEFAULT 'draft' NOT NULL,
	"logo_url" text,
	"support_handle" text,
	"telegram_channel_id" text,
	"bot_ui_config_json" jsonb NOT NULL,
	"ui_config_json" jsonb NOT NULL,
	"payment_config_json" jsonb NOT NULL,
	"suspended_reason" text,
	"suspended_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"deleted_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"password_hash" text,
	"display_name" text NOT NULL,
	"avatar_url" text,
	"platform_role" "platform_role" DEFAULT 'user' NOT NULL,
	"mfa_enabled" boolean DEFAULT false NOT NULL,
	"mfa_secret_encrypted" text,
	"session_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"wallet_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"type" "wallet_tx_type" NOT NULL,
	"amount_minor" bigint NOT NULL,
	"balance_after_minor" bigint NOT NULL,
	"currency" "currency" NOT NULL,
	"order_id" uuid,
	"payment_transaction_id" uuid,
	"dedupe_key" text,
	"actor_user_id" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_tx_balance_after_check" CHECK ("wallet_transactions"."balance_after_minor" >= 0)
);
--> statement-breakpoint
ALTER TABLE "admin_impersonation_sessions" ADD CONSTRAINT "admin_impersonation_sessions_admin_user_id_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_impersonation_sessions" ADD CONSTRAINT "admin_impersonation_sessions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_connections" ADD CONSTRAINT "channel_connections_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_contacts" ADD CONSTRAINT "channel_contacts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_contacts" ADD CONSTRAINT "channel_contacts_conn_store_fk" FOREIGN KEY ("store_id","connection_id") REFERENCES "public"."channel_connections"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_contacts" ADD CONSTRAINT "channel_contacts_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_credentials" ADD CONSTRAINT "channel_credentials_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_credentials" ADD CONSTRAINT "channel_credentials_conn_store_fk" FOREIGN KEY ("store_id","connection_id") REFERENCES "public"."channel_connections"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conversation_reads_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversation_reads" ADD CONSTRAINT "conv_reads_conv_store_fk" FOREIGN KEY ("store_id","conversation_id") REFERENCES "public"."conversations"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_automation_paused_by_users_id_fk" FOREIGN KEY ("automation_paused_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_conn_store_fk" FOREIGN KEY ("store_id","connection_id") REFERENCES "public"."channel_connections"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_contact_store_fk" FOREIGN KEY ("store_id","connection_id","customer_id","contact_id") REFERENCES "public"."channel_contacts"("store_id","connection_id","customer_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_wallets" ADD CONSTRAINT "customer_wallets_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_wallets" ADD CONSTRAINT "customer_wallets_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_stock_items" ADD CONSTRAINT "digital_stock_items_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_stock_items" ADD CONSTRAINT "digital_stock_variant_store_fk" FOREIGN KEY ("store_id","variant_id") REFERENCES "public"."product_variants"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_stock_items" ADD CONSTRAINT "digital_stock_res_order_fk" FOREIGN KEY ("store_id","reserved_order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "digital_stock_items" ADD CONSTRAINT "digital_stock_deliv_order_fk" FOREIGN KEY ("store_id","delivered_order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD CONSTRAINT "inbound_events_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inbound_events" ADD CONSTRAINT "inbound_events_conn_store_fk" FOREIGN KEY ("store_id","connection_id") REFERENCES "public"."channel_connections"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_submissions" ADD CONSTRAINT "kyc_submissions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_submissions" ADD CONSTRAINT "kyc_submissions_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_attachments_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_attachments" ADD CONSTRAINT "message_att_msg_store_fk" FOREIGN KEY ("store_id","message_id") REFERENCES "public"."messages"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_conn_store_fk" FOREIGN KEY ("store_id","connection_id") REFERENCES "public"."channel_connections"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "message_outbox" ADD CONSTRAINT "message_outbox_msg_store_fk" FOREIGN KEY ("store_id","conversation_id","message_id") REFERENCES "public"."messages"("store_id","conversation_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_user_id_users_id_fk" FOREIGN KEY ("sender_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conv_store_fk" FOREIGN KEY ("store_id","conversation_id") REFERENCES "public"."conversations"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conn_store_fk" FOREIGN KEY ("store_id","connection_id") REFERENCES "public"."channel_connections"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_confirmed_by_user_id_users_id_fk" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_conv_store_fk" FOREIGN KEY ("store_id","conversation_id") REFERENCES "public"."conversations"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_order_store_fk" FOREIGN KEY ("store_id","confirmed_order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_variant_store_fk" FOREIGN KEY ("store_id","product_id","variant_id") REFERENCES "public"."product_variants"("store_id","product_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_status_events" ADD CONSTRAINT "order_status_events_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cod_collected_by_user_id_users_id_fk" FOREIGN KEY ("cod_collected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_zone_store_fk" FOREIGN KEY ("store_id","delivery_zone_id") REFERENCES "public"."delivery_zones"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "outbox_events" ADD CONSTRAINT "outbox_events_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_verified_by_user_id_users_id_fk" FOREIGN KEY ("verified_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "pay_req_conv_store_fk" FOREIGN KEY ("store_id","conversation_id") REFERENCES "public"."conversations"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "pay_req_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "pay_req_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "pay_req_att_store_fk" FOREIGN KEY ("store_id","slip_attachment_id") REFERENCES "public"."message_attachments"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD CONSTRAINT "pay_req_msg_store_fk" FOREIGN KEY ("store_id","receipt_message_id") REFERENCES "public"."messages"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_tx_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_tx_req_store_fk" FOREIGN KEY ("store_id","payment_request_id") REFERENCES "public"."payment_requests"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_tx_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_tx_wallet_store_fk" FOREIGN KEY ("store_id","wallet_id") REFERENCES "public"."customer_wallets"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_tx_parent_store_fk" FOREIGN KEY ("store_id","parent_transaction_id") REFERENCES "public"."payment_transactions"("store_id","id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_prod_store_fk" FOREIGN KEY ("store_id","product_id") REFERENCES "public"."products"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_cat_store_fk" FOREIGN KEY ("store_id","category_id") REFERENCES "public"."categories"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quick_replies" ADD CONSTRAINT "quick_replies_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement_logs" ADD CONSTRAINT "settlement_logs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_logs" ADD CONSTRAINT "stock_adjustment_logs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_logs" ADD CONSTRAINT "stock_adjustment_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_adjustment_logs" ADD CONSTRAINT "stock_adj_variant_store_fk" FOREIGN KEY ("store_id","product_id","variant_id") REFERENCES "public"."product_variants"("store_id","product_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_reservations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_res_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_res_variant_store_fk" FOREIGN KEY ("store_id","variant_id") REFERENCES "public"."product_variants"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_reservations" ADD CONSTRAINT "stock_res_digital_store_fk" FOREIGN KEY ("store_id","variant_id","digital_stock_item_id") REFERENCES "public"."digital_stock_items"("store_id","variant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_entitlements" ADD CONSTRAINT "store_entitlements_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_entitlements" ADD CONSTRAINT "store_entitlements_updated_by_user_id_users_id_fk" FOREIGN KEY ("updated_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_invitations" ADD CONSTRAINT "store_invitations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_invitations" ADD CONSTRAINT "store_invitations_invited_by_user_id_users_id_fk" FOREIGN KEY ("invited_by_user_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_members" ADD CONSTRAINT "store_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "store_payment_configs" ADD CONSTRAINT "store_payment_configs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stores" ADD CONSTRAINT "stores_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_tx_wallet_store_fk" FOREIGN KEY ("store_id","customer_id","currency","wallet_id") REFERENCES "public"."customer_wallets"("store_id","customer_id","currency","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_tx_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_tx_payment_store_fk" FOREIGN KEY ("store_id","payment_transaction_id") REFERENCES "public"."payment_transactions"("store_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_impersonation_store_expires_idx" ON "admin_impersonation_sessions" USING btree ("store_id","expires_at");--> statement-breakpoint
CREATE INDEX "admin_impersonation_admin_created_idx" ON "admin_impersonation_sessions" USING btree ("admin_user_id","created_at");--> statement-breakpoint
CREATE INDEX "categories_store_sort_idx" ON "categories" USING btree ("store_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_connections_active_provider_account_uidx" ON "channel_connections" USING btree ("provider","external_account_id") WHERE "channel_connections"."status" <> 'disconnected' AND "channel_connections"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "channel_connections_store_provider_status_idx" ON "channel_connections" USING btree ("store_id","provider","status");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_contacts_conn_ext_user_uidx" ON "channel_contacts" USING btree ("connection_id","external_user_id");--> statement-breakpoint
CREATE INDEX "channel_contacts_store_customer_idx" ON "channel_contacts" USING btree ("store_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "channel_credentials_connection_uidx" ON "channel_credentials" USING btree ("connection_id");--> statement-breakpoint
CREATE INDEX "channel_credentials_store_idx" ON "channel_credentials" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "conversation_reads_conv_user_idx" ON "conversation_reads" USING btree ("conversation_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_conn_thread_uidx" ON "conversations" USING btree ("connection_id","external_thread_id");--> statement-breakpoint
CREATE INDEX "conversations_store_conn_status_idx" ON "conversations" USING btree ("store_id","channel","connection_id","status","last_message_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "conversations_store_status_last_msg_idx" ON "conversations" USING btree ("store_id","status","last_message_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "conversations_store_customer_idx" ON "conversations" USING btree ("store_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_wallets_store_customer_currency_uidx" ON "customer_wallets" USING btree ("store_id","customer_id","currency");--> statement-breakpoint
CREATE INDEX "delivery_zones_store_active_sort_idx" ON "delivery_zones" USING btree ("store_id","active","sort_order");--> statement-breakpoint
CREATE INDEX "digital_stock_items_store_variant_status_idx" ON "digital_stock_items" USING btree ("store_id","variant_id","status");--> statement-breakpoint
CREATE INDEX "digital_stock_items_delivered_order_idx" ON "digital_stock_items" USING btree ("delivered_order_id") WHERE "digital_stock_items"."delivered_order_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_keys_scope_key_uidx" ON "idempotency_keys" USING btree ("scope_key","idempotency_key");--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_idx" ON "idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "inbound_events_conn_dedupe_uidx" ON "inbound_events" USING btree ("connection_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "inbound_events_claim_idx" ON "inbound_events" USING btree ("status","next_attempt_at","lease_until") WHERE "inbound_events"."status" IN ('pending', 'failed', 'processing');--> statement-breakpoint
CREATE INDEX "inbound_events_store_created_idx" ON "inbound_events" USING btree ("store_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "kyc_submissions_store_status_idx" ON "kyc_submissions" USING btree ("store_id","status");--> statement-breakpoint
CREATE INDEX "kyc_submissions_status_submitted_idx" ON "kyc_submissions" USING btree ("status","submitted_at");--> statement-breakpoint
CREATE INDEX "message_attachments_message_idx" ON "message_attachments" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "message_attachments_store_id_idx" ON "message_attachments" USING btree ("store_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "message_outbox_message_uidx" ON "message_outbox" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "message_outbox_claim_idx" ON "message_outbox" USING btree ("provider","state","next_attempt_at","lease_until") WHERE "message_outbox"."state" IN ('pending', 'failed', 'processing');--> statement-breakpoint
CREATE INDEX "message_outbox_store_conv_idx" ON "message_outbox" USING btree ("store_id","conversation_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_seq_uidx" ON "messages" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "messages_conversation_seq_idx" ON "messages" USING btree ("conversation_id","seq" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "messages_store_seq_idx" ON "messages" USING btree ("store_id","seq" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "messages_store_created_at_idx" ON "messages" USING btree ("store_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "messages_conv_dir_provider_uidx" ON "messages" USING btree ("conversation_id","direction","provider_message_id") WHERE "messages"."provider_message_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "messages_conv_outbound_client_key_uidx" ON "messages" USING btree ("conversation_id","client_idempotency_key") WHERE "messages"."direction" = 'outbound' AND "messages"."client_idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_seq_uidx" ON "notifications" USING btree ("seq");--> statement-breakpoint
CREATE INDEX "notifications_user_seq_idx" ON "notifications" USING btree ("user_id","seq" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "notifications_user_unread_idx" ON "notifications" USING btree ("user_id","seq" DESC NULLS LAST) WHERE "notifications"."read_at" IS NULL;--> statement-breakpoint
CREATE INDEX "notifications_user_store_seq_idx" ON "notifications" USING btree ("user_id","store_id","seq" DESC NULLS LAST) WHERE "notifications"."store_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_user_dedupe_uidx" ON "notifications" USING btree ("user_id","dedupe_key") WHERE "notifications"."dedupe_key" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "notifications_retention_idx" ON "notifications" USING btree ("read_at","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_accounts_provider_account_uidx" ON "oauth_accounts" USING btree ("provider","provider_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_accounts_user_provider_uidx" ON "oauth_accounts" USING btree ("user_id","provider");--> statement-breakpoint
CREATE INDEX "order_drafts_store_conv_created_idx" ON "order_drafts" USING btree ("store_id","conversation_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "order_drafts_store_status_created_idx" ON "order_drafts" USING btree ("store_id","status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "order_drafts_confirmed_order_uidx" ON "order_drafts" USING btree ("confirmed_order_id") WHERE "order_drafts"."confirmed_order_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "order_items_store_order_idx" ON "order_items" USING btree ("store_id","order_id");--> statement-breakpoint
CREATE INDEX "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_status_events_store_order_idx" ON "order_status_events" USING btree ("store_id","order_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "orders_store_number_uidx" ON "orders" USING btree ("store_id","order_number");--> statement-breakpoint
CREATE INDEX "orders_store_pay_fulfill_created_idx" ON "orders" USING btree ("store_id","payment_status","fulfillment_status","created_at");--> statement-breakpoint
CREATE INDEX "orders_store_customer_created_idx" ON "orders" USING btree ("store_id","customer_id","created_at");--> statement-breakpoint
CREATE INDEX "orders_store_created_id_idx" ON "orders" USING btree ("store_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "organization_members_org_user_uidx" ON "organization_members" USING btree ("organization_id","user_id");--> statement-breakpoint
CREATE INDEX "organization_members_user_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_slug_active_uidx" ON "organizations" USING btree ("slug") WHERE "organizations"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "organizations_owner_idx" ON "organizations" USING btree ("owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "outbox_events_store_dedupe_uidx" ON "outbox_events" USING btree ("store_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "outbox_events_pending_idx" ON "outbox_events" USING btree ("processed_at","created_at") WHERE "outbox_events"."processed_at" IS NULL;--> statement-breakpoint
CREATE INDEX "outbox_events_claim_idx" ON "outbox_events" USING btree ("status","next_attempt_at","lease_until","created_at") WHERE "outbox_events"."status" IN ('pending', 'processing');--> statement-breakpoint
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_uidx" ON "password_reset_tokens" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "password_reset_tokens_user_created_idx" ON "password_reset_tokens" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "password_reset_tokens_expires_at_idx" ON "password_reset_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_requests_public_token_uidx" ON "payment_requests" USING btree ("public_token");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_requests_store_provider_tx_uidx" ON "payment_requests" USING btree ("store_id","provider_tx_ref") WHERE "payment_requests"."provider_tx_ref" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payment_requests_store_status_created_id_idx" ON "payment_requests" USING btree ("store_id","status","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payment_requests_store_conv_created_idx" ON "payment_requests" USING btree ("store_id","conversation_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payment_requests_pending_tier2_idx" ON "payment_requests" USING btree ("status","khqr_tier","expires_at") WHERE "payment_requests"."status" = 'pending' AND "payment_requests"."khqr_md5" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payment_transactions_store_order_idx" ON "payment_transactions" USING btree ("store_id","order_id");--> statement-breakpoint
CREATE INDEX "payment_transactions_store_req_idx" ON "payment_transactions" USING btree ("store_id","payment_request_id") WHERE "payment_transactions"."payment_request_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payment_transactions_store_status_idx" ON "payment_transactions" USING btree ("store_id","status","created_at");--> statement-breakpoint
CREATE INDEX "payment_transactions_tier2_pending_idx" ON "payment_transactions" USING btree ("created_at") WHERE "payment_transactions"."status" = 'pending' AND "payment_transactions"."tier" = 'tier2';--> statement-breakpoint
CREATE UNIQUE INDEX "payment_tx_store_prov_env_tran_uidx" ON "payment_transactions" USING btree ("store_id","provider","environment","tran_id") WHERE "payment_transactions"."tran_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "payment_transactions_store_settled_idx" ON "payment_transactions" USING btree ("store_id","settled_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "platform_audit_logs_store_created_idx" ON "platform_audit_logs" USING btree ("store_id","created_at");--> statement-breakpoint
CREATE INDEX "platform_audit_logs_actor_created_idx" ON "platform_audit_logs" USING btree ("actor_user_id","created_at");--> statement-breakpoint
CREATE INDEX "platform_audit_logs_created_id_idx" ON "platform_audit_logs" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "product_variants_store_sku_uidx" ON "product_variants" USING btree ("store_id","sku");--> statement-breakpoint
CREATE INDEX "product_variants_store_product_idx" ON "product_variants" USING btree ("store_id","product_id");--> statement-breakpoint
CREATE INDEX "products_store_category_idx" ON "products" USING btree ("store_id","category_id");--> statement-breakpoint
CREATE INDEX "products_store_active_idx" ON "products" USING btree ("store_id","active");--> statement-breakpoint
CREATE UNIQUE INDEX "quick_replies_store_shortcut_uidx" ON "quick_replies" USING btree ("store_id","shortcut");--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_logs_store_date_cur_method_uidx" ON "settlement_logs" USING btree ("store_id","settlement_date","currency","payment_method");--> statement-breakpoint
CREATE INDEX "stock_adjustment_logs_store_created_idx" ON "stock_adjustment_logs" USING btree ("store_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_reservations_active_expires_idx" ON "stock_reservations" USING btree ("expires_at") WHERE "stock_reservations"."status" = 'active';--> statement-breakpoint
CREATE INDEX "stock_reservations_store_order_idx" ON "stock_reservations" USING btree ("store_id","order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stock_res_active_digital_uidx" ON "stock_reservations" USING btree ("digital_stock_item_id") WHERE "stock_reservations"."status" = 'active' AND "stock_reservations"."digital_stock_item_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "store_entitlements_store_uidx" ON "store_entitlements" USING btree ("store_id");--> statement-breakpoint
CREATE INDEX "store_invitations_store_email_idx" ON "store_invitations" USING btree ("store_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "store_invitations_token_hash_uidx" ON "store_invitations" USING btree ("token_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "store_members_store_user_uidx" ON "store_members" USING btree ("store_id","user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "store_members_store_telegram_uidx" ON "store_members" USING btree ("store_id","telegram_chat_id") WHERE "store_members"."telegram_chat_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "store_members_store_role_idx" ON "store_members" USING btree ("store_id","role");--> statement-breakpoint
CREATE INDEX "store_members_user_idx" ON "store_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "stores_slug_active_uidx" ON "stores" USING btree ("slug") WHERE "stores"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "stores_org_idx" ON "stores" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uidx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "wallet_transactions_store_customer_created_idx" ON "wallet_transactions" USING btree ("store_id","customer_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_tx_store_dedupe_uidx" ON "wallet_transactions" USING btree ("store_id","dedupe_key") WHERE "wallet_transactions"."dedupe_key" IS NOT NULL;