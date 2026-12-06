DO $$ BEGIN
	ALTER TYPE "public"."payment_request_status" ADD VALUE IF NOT EXISTS 'rejected';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."order_payment_proof_status" AS ENUM('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."order_payment_proof_submitter" AS ENUM('customer', 'staff');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."subscription_billing_cycle" AS ENUM('monthly', 'yearly');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."store_subscription_status" AS ENUM('trialing', 'active', 'past_due', 'expired', 'cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."subscription_invoice_status" AS ENUM('open', 'awaiting_verification', 'paid', 'rejected', 'void', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."subscription_submission_status" AS ENUM('pending', 'approved', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "store_qr_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"bank_name" text NOT NULL,
	"account_name" text NOT NULL,
	"account_number_masked" text,
	"currency" "currency" NOT NULL,
	"qr_image_url" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_qr_accounts_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "store_qr_accounts_sort_order_check" CHECK ("store_qr_accounts"."sort_order" >= 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "platform_qr_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"bank_name" text NOT NULL,
	"account_name" text NOT NULL,
	"account_number_masked" text,
	"currency" "currency" NOT NULL,
	"qr_image_url" text NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "platform_qr_accounts_sort_order_check" CHECK ("platform_qr_accounts"."sort_order" >= 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription_plans" (
	"code" "entitlement_plan" PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"tagline" text DEFAULT '' NOT NULL,
	"monthly_price_usd_minor" bigint DEFAULT 0 NOT NULL,
	"yearly_price_usd_minor" bigint DEFAULT 0 NOT NULL,
	"max_stores" integer DEFAULT 1 NOT NULL,
	"max_products" integer DEFAULT 20 NOT NULL,
	"max_staff" integer DEFAULT 3 NOT NULL,
	"max_broadcasts_per_month" integer DEFAULT 0 NOT NULL,
	"khqr_tier" "khqr_tier" DEFAULT 'tier1' NOT NULL,
	"wallet_enabled" boolean DEFAULT true NOT NULL,
	"features_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_plans_prices_check" CHECK ("subscription_plans"."monthly_price_usd_minor" >= 0 AND "subscription_plans"."yearly_price_usd_minor" >= 0),
	CONSTRAINT "subscription_plans_limits_check" CHECK ("subscription_plans"."max_stores" >= 1 AND "subscription_plans"."max_products" >= 1 AND "subscription_plans"."max_staff" >= 1 AND "subscription_plans"."max_broadcasts_per_month" >= 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "store_subscriptions" (
	"store_id" uuid PRIMARY KEY NOT NULL,
	"plan_code" "entitlement_plan" DEFAULT 'free' NOT NULL,
	"billing_cycle" "subscription_billing_cycle" DEFAULT 'monthly' NOT NULL,
	"status" "store_subscription_status" DEFAULT 'active' NOT NULL,
	"current_period_start" timestamp with time zone DEFAULT now() NOT NULL,
	"current_period_end" timestamp with time zone,
	"grace_ends_at" timestamp with time zone,
	"last_reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription_invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_number" text NOT NULL,
	"store_id" uuid NOT NULL,
	"plan_code" "entitlement_plan" NOT NULL,
	"billing_cycle" "subscription_billing_cycle" DEFAULT 'monthly' NOT NULL,
	"currency" "currency" DEFAULT 'USD' NOT NULL,
	"amount_minor" bigint NOT NULL,
	"usd_to_khr_rate" integer DEFAULT 4100 NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"status" "subscription_invoice_status" DEFAULT 'open' NOT NULL,
	"platform_qr_account_id" uuid,
	"qr_bank_name" text,
	"qr_account_name" text,
	"qr_account_number_masked" text,
	"qr_image_url" text,
	"qr_instructions" text,
	"due_at" timestamp with time zone NOT NULL,
	"paid_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_invoices_amount_check" CHECK ("subscription_invoices"."amount_minor" > 0 AND "subscription_invoices"."usd_to_khr_rate" > 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "subscription_payment_submissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"store_id" uuid NOT NULL,
	"platform_qr_account_id" uuid,
	"submitted_by_user_id" uuid,
	"transaction_ref" text NOT NULL,
	"normalized_tx_ref" text NOT NULL,
	"sender_bank_name" text NOT NULL,
	"sender_account_name" text,
	"transferred_amount_minor" bigint NOT NULL,
	"currency" "currency" NOT NULL,
	"transferred_at" timestamp with time zone,
	"slip_object_key" text,
	"slip_hash_sha256" text,
	"status" "subscription_submission_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"bank_statement_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sub_pay_submissions_amount_check" CHECK ("subscription_payment_submissions"."transferred_amount_minor" > 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "order_payment_proofs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"order_id" uuid,
	"payment_request_id" uuid,
	"qr_account_id" uuid,
	"submitted_by_type" "order_payment_proof_submitter" DEFAULT 'customer' NOT NULL,
	"submitted_by_user_id" uuid,
	"sender_bank_name" text,
	"transaction_ref" text,
	"normalized_tx_ref" text,
	"claimed_amount_minor" bigint,
	"currency" "currency" NOT NULL,
	"transferred_at" timestamp with time zone,
	"slip_object_key" text,
	"slip_hash_sha256" text,
	"status" "order_payment_proof_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by_user_id" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "order_payment_proofs_target_check" CHECK ("order_payment_proofs"."order_id" IS NOT NULL OR "order_payment_proofs"."payment_request_id" IS NOT NULL),
	CONSTRAINT "order_payment_proofs_amount_check" CHECK ("order_payment_proofs"."claimed_amount_minor" IS NULL OR "order_payment_proofs"."claimed_amount_minor" >= 0)
);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "qr_account_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "qr_bank_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "qr_account_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "qr_currency" "currency";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "qr_instructions" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "qr_image_url" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "payment_reference" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "qr_account_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "qr_bank_name" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "qr_account_name" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "qr_account_number_masked" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "qr_instructions" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "submitted_tx_ref" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "slip_object_key" text;--> statement-breakpoint
ALTER TABLE "payment_requests" ADD COLUMN IF NOT EXISTS "rejection_reason" text;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "store_qr_accounts" ADD CONSTRAINT "store_qr_accounts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "platform_qr_accounts" ADD CONSTRAINT "platform_qr_accounts_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "store_subscriptions" ADD CONSTRAINT "store_subscriptions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "store_subscriptions" ADD CONSTRAINT "store_subscriptions_plan_code_subscription_plans_code_fk" FOREIGN KEY ("plan_code") REFERENCES "public"."subscription_plans"("code") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_plan_code_subscription_plans_code_fk" FOREIGN KEY ("plan_code") REFERENCES "public"."subscription_plans"("code") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_platform_qr_account_id_platform_qr_accounts_id_fk" FOREIGN KEY ("platform_qr_account_id") REFERENCES "public"."platform_qr_accounts"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_payment_submissions" ADD CONSTRAINT "subscription_payment_submissions_invoice_id_subscription_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."subscription_invoices"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_payment_submissions" ADD CONSTRAINT "subscription_payment_submissions_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_payment_submissions" ADD CONSTRAINT "subscription_payment_submissions_platform_qr_account_id_platform_qr_accounts_id_fk" FOREIGN KEY ("platform_qr_account_id") REFERENCES "public"."platform_qr_accounts"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_payment_submissions" ADD CONSTRAINT "subscription_payment_submissions_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "subscription_payment_submissions" ADD CONSTRAINT "subscription_payment_submissions_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_payment_proofs" ADD CONSTRAINT "order_payment_proofs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_payment_proofs" ADD CONSTRAINT "order_proofs_order_store_fk" FOREIGN KEY ("store_id","order_id") REFERENCES "public"."orders"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_payment_proofs" ADD CONSTRAINT "order_proofs_req_store_fk" FOREIGN KEY ("store_id","payment_request_id") REFERENCES "public"."payment_requests"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_payment_proofs" ADD CONSTRAINT "order_proofs_qr_store_fk" FOREIGN KEY ("store_id","qr_account_id") REFERENCES "public"."store_qr_accounts"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_payment_proofs" ADD CONSTRAINT "order_payment_proofs_submitted_by_user_id_users_id_fk" FOREIGN KEY ("submitted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_payment_proofs" ADD CONSTRAINT "order_payment_proofs_reviewed_by_user_id_users_id_fk" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "orders" ADD CONSTRAINT "orders_qr_account_store_fk" FOREIGN KEY ("store_id","qr_account_id") REFERENCES "public"."store_qr_accounts"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "payment_requests" ADD CONSTRAINT "pay_req_qr_store_fk" FOREIGN KEY ("store_id","qr_account_id") REFERENCES "public"."store_qr_accounts"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "store_qr_accounts_default_active_uidx" ON "store_qr_accounts" USING btree ("store_id") WHERE "store_qr_accounts"."is_default" = true AND "store_qr_accounts"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "store_qr_accounts_store_active_sort_idx" ON "store_qr_accounts" USING btree ("store_id","active","sort_order");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "store_qr_accounts_store_archived_idx" ON "store_qr_accounts" USING btree ("store_id","archived_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "platform_qr_accounts_default_active_uidx" ON "platform_qr_accounts" USING btree ("is_default") WHERE "platform_qr_accounts"."is_default" = true AND "platform_qr_accounts"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_qr_accounts_active_sort_idx" ON "platform_qr_accounts" USING btree ("active","sort_order");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "store_subscriptions_status_period_end_idx" ON "store_subscriptions" USING btree ("status","current_period_end");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "subscription_invoices_number_uidx" ON "subscription_invoices" USING btree ("invoice_number");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_invoices_store_created_idx" ON "subscription_invoices" USING btree ("store_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_invoices_status_due_idx" ON "subscription_invoices" USING btree ("status","due_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscription_invoices_paid_at_idx" ON "subscription_invoices" USING btree ("paid_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sub_pay_submissions_tx_ref_active_uidx" ON "subscription_payment_submissions" USING btree ("normalized_tx_ref") WHERE "subscription_payment_submissions"."status" IN ('pending', 'approved');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sub_pay_submissions_invoice_created_idx" ON "subscription_payment_submissions" USING btree ("invoice_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sub_pay_submissions_status_created_idx" ON "subscription_payment_submissions" USING btree ("status","created_at" DESC,"id" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sub_pay_submissions_store_created_idx" ON "subscription_payment_submissions" USING btree ("store_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sub_pay_submissions_slip_hash_idx" ON "subscription_payment_submissions" USING btree ("slip_hash_sha256") WHERE "subscription_payment_submissions"."slip_hash_sha256" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "order_payment_proofs_store_tx_ref_active_uidx" ON "order_payment_proofs" USING btree ("store_id","normalized_tx_ref") WHERE "order_payment_proofs"."normalized_tx_ref" IS NOT NULL AND "order_payment_proofs"."status" IN ('pending', 'approved');--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_payment_proofs_store_order_created_idx" ON "order_payment_proofs" USING btree ("store_id","order_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_payment_proofs_store_req_created_idx" ON "order_payment_proofs" USING btree ("store_id","payment_request_id","created_at" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_payment_proofs_store_slip_hash_idx" ON "order_payment_proofs" USING btree ("store_id","slip_hash_sha256") WHERE "order_payment_proofs"."slip_hash_sha256" IS NOT NULL;--> statement-breakpoint
INSERT INTO "subscription_plans" (
	"code",
	"name",
	"tagline",
	"monthly_price_usd_minor",
	"yearly_price_usd_minor",
	"max_stores",
	"max_products",
	"max_staff",
	"max_broadcasts_per_month",
	"khqr_tier",
	"wallet_enabled",
	"features_json",
	"active",
	"sort_order"
)
VALUES
	(
		'free',
		'Free',
		'Get started with manual QR payments and up to 20 products.',
		0,
		0,
		1,
		20,
		2,
		0,
		'tier1',
		true,
		'["1 store & Telegram bot","Up to 20 products & 2 staff seats","Manual QR & static KHQR payments","Shared customer inbox"]'::jsonb,
		true,
		0
	),
	(
		'starter',
		'Starter',
		'Single store with reusable bank QRs, ABA PayWay, and shared inbox.',
		1500,
		14400,
		1,
		100,
		5,
		5,
		'tier1',
		true,
		'["1 store & Telegram/Messenger inbox","Up to 100 products & 5 staff seats","Reusable bank QR accounts & slip verification","Delivery providers & counter POS"]'::jsonb,
		true,
		1
	),
	(
		'growth',
		'Growth',
		'Growing merchant with higher catalog, staff limits, and broadcasts.',
		3900,
		37400,
		3,
		500,
		15,
		25,
		'tier2',
		true,
		'["Up to 3 stores & 15 staff per store","Up to 500 products per store","Tier 2 dynamic KHQR & ABA PayWay","25 monthly broadcasts & finance exports"]'::jsonb,
		true,
		2
	),
	(
		'pro',
		'Pro',
		'High-volume multi-branch retail with maximum limits and priority tools.',
		8900,
		85400,
		15,
		5000,
		50,
		100,
		'tier2',
		true,
		'["Up to 15 stores & 50 staff per store","Up to 5,000 products per store","Tier 2 dynamic KHQR, ABA PayWay & manual QRs","100 monthly broadcasts & full audit history"]'::jsonb,
		true,
		3
	)
ON CONFLICT ("code") DO NOTHING;--> statement-breakpoint
INSERT INTO "store_subscriptions" (
	"store_id",
	"plan_code",
	"billing_cycle",
	"status",
	"current_period_start",
	"current_period_end"
)
SELECT
	se."store_id",
	se."plan",
	'monthly',
	'active',
	se."created_at",
	CASE WHEN se."plan" = 'free' THEN NULL ELSE now() + interval '30 days' END
FROM "store_entitlements" AS se
ON CONFLICT ("store_id") DO NOTHING;--> statement-breakpoint
INSERT INTO "store_qr_accounts" (
	"store_id",
	"bank_name",
	"account_name",
	"currency",
	"qr_image_url",
	"instructions",
	"is_default",
	"active",
	"sort_order"
)
SELECT
	s."id",
	COALESCE(NULLIF(trim(s."payment_config_json"->>'acquiringBank'), ''), 'Bank QR'),
	COALESCE(NULLIF(trim(s."payment_config_json"->>'merchantName'), ''), s."name"),
	s."currency",
	trim(s."payment_config_json"->>'staticQrImageUrl'),
	'',
	true,
	true,
	0
FROM "stores" AS s
WHERE s."deleted_at" IS NULL
	AND NULLIF(trim(s."payment_config_json"->>'staticQrImageUrl'), '') IS NOT NULL
	AND NOT EXISTS (
		SELECT 1 FROM "store_qr_accounts" AS sq WHERE sq."store_id" = s."id"
	);
