DO $$ BEGIN
  CREATE TYPE "public"."organization_role" AS ENUM('org_owner', 'org_admin', 'org_member');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."organization_plan" AS ENUM('starter', 'pro', 'multi_branch');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."payway_environment" AS ENUM('sandbox', 'production');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."payment_provider" AS ENUM('aba_payway', 'cod', 'wallet');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."payment_tx_type" AS ENUM('full', 'deposit', 'balance', 'refund');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."cod_status" AS ENUM('unpaid', 'collected', 'failed');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE IF NOT EXISTS 'partially_paid';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE IF NOT EXISTS 'refunded';--> statement-breakpoint
ALTER TYPE "public"."order_status" ADD VALUE IF NOT EXISTS 'partially_refunded';--> statement-breakpoint
ALTER TYPE "public"."payment_method" ADD VALUE IF NOT EXISTS 'aba_payway';--> statement-breakpoint
ALTER TYPE "public"."payment_method" ADD VALUE IF NOT EXISTS 'cod';--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"billing_email" text,
	"plan" "organization_plan" DEFAULT 'starter' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "organization_members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" "organization_role" DEFAULT 'org_member' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "store_payment_configs" (
	"store_id" uuid PRIMARY KEY NOT NULL,
	"provider" "payment_provider" DEFAULT 'aba_payway' NOT NULL,
	"environment" "payway_environment" DEFAULT 'sandbox' NOT NULL,
	"merchant_id_encrypted" text,
	"api_key_encrypted" text,
	"rsa_public_key_encrypted" text,
	"enabled_methods" text[] DEFAULT ARRAY['khqr','abapay','cod']::text[] NOT NULL,
	"usd_to_khr_rate" integer DEFAULT 4100 NOT NULL,
	"allow_deposits" boolean DEFAULT false NOT NULL,
	"default_deposit_percent" integer DEFAULT 30 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_payment_configs_fx_rate_check" CHECK ("store_payment_configs"."usd_to_khr_rate" > 0),
	CONSTRAINT "store_payment_configs_deposit_pct_check" CHECK ("store_payment_configs"."default_deposit_percent" BETWEEN 1 AND 99)
);--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "organization_id" uuid;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "deleted_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_zone_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "exchange_rate_khr" integer DEFAULT 4100 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "paid_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "refunded_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cod_status" "cod_status";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cod_collected_by_user_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cod_collected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "provider" "payment_provider" DEFAULT 'aba_payway' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "tran_id" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "tx_type" "payment_tx_type" DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "parent_transaction_id" uuid;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "payment_option" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "exchange_rate_khr" integer;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "callback_payload_json" jsonb;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "settled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "checkout_url" text;--> statement-breakpoint
ALTER TABLE "payment_transactions" ADD COLUMN IF NOT EXISTS "abapay_deeplink" text;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "organizations" ADD CONSTRAINT "organizations_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "store_payment_configs" ADD CONSTRAINT "store_payment_configs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stores" ADD CONSTRAINT "stores_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "stores" ADD CONSTRAINT "stores_deleted_by_user_id_users_id_fk" FOREIGN KEY ("deleted_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_cod_collected_by_user_id_users_id_fk" FOREIGN KEY ("cod_collected_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_exchange_rate_check" CHECK ("orders"."exchange_rate_khr" > 0);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_refunded_check" CHECK ("orders"."paid_minor" >= 0 AND "orders"."refunded_minor" >= 0);
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_parent_transaction_id_payment_transactions_id_fk" FOREIGN KEY ("parent_transaction_id") REFERENCES "public"."payment_transactions"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "organizations_slug_active_uidx" ON "organizations" USING btree ("slug") WHERE ("deleted_at" IS NULL);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "organizations_owner_idx" ON "organizations" USING btree ("owner_user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "organization_members_org_user_uidx" ON "organization_members" USING btree ("organization_id", "user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "organization_members_user_idx" ON "organization_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stores_org_idx" ON "stores" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "payment_transactions_provider_tran_uidx" ON "payment_transactions" USING btree ("provider", "tran_id") WHERE ("tran_id" IS NOT NULL);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "payment_transactions_store_settled_idx" ON "payment_transactions" USING btree ("store_id", "settled_at" DESC);--> statement-breakpoint
DO $$
DECLARE
  rec RECORD;
  v_owner_id uuid;
  v_org_id uuid;
  v_org_slug text;
BEGIN
  FOR rec IN
    SELECT s.id, s.name, s.slug
    FROM "stores" s
    WHERE s.organization_id IS NULL
  LOOP
    SELECT sm.user_id INTO v_owner_id
    FROM "store_members" sm
    WHERE sm.store_id = rec.id
    ORDER BY CASE WHEN sm.role = 'owner' THEN 0 ELSE 1 END, sm.created_at ASC
    LIMIT 1;

    IF v_owner_id IS NOT NULL THEN
      v_org_slug := rec.slug;
      IF EXISTS (
        SELECT 1 FROM "organizations" o
        WHERE o.slug = v_org_slug AND o.deleted_at IS NULL
      ) THEN
        v_org_slug := rec.slug || '-' || substr(rec.id::text, 1, 8);
      END IF;

      INSERT INTO "organizations" ("name", "slug", "owner_user_id", "plan")
      VALUES (rec.name, v_org_slug, v_owner_id, 'starter')
      RETURNING "id" INTO v_org_id;

      INSERT INTO "organization_members" ("organization_id", "user_id", "role")
      VALUES (v_org_id, v_owner_id, 'org_owner')
      ON CONFLICT ("organization_id", "user_id") DO NOTHING;

      UPDATE "stores"
      SET "organization_id" = v_org_id
      WHERE "id" = rec.id AND "organization_id" IS NULL;
    END IF;
  END LOOP;
END $$;
