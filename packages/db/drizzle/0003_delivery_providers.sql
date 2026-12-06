DO $$ BEGIN
	CREATE TYPE "public"."delivery_fee_collection_mode" AS ENUM('included_in_order', 'pay_to_courier');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	CREATE TYPE "public"."order_fulfillment_mode" AS ENUM('delivery', 'pickup');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "delivery_providers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"name_km" text DEFAULT '' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"supports_cod" boolean DEFAULT true NOT NULL,
	"tracking_url_template" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_providers_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "delivery_providers_sort_order_check" CHECK ("delivery_providers"."sort_order" >= 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "delivery_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"provider_id" uuid NOT NULL,
	"zone_id" uuid,
	"name" text NOT NULL,
	"name_km" text DEFAULT '' NOT NULL,
	"currency" "currency" NOT NULL,
	"fee_minor" bigint DEFAULT 0 NOT NULL,
	"free_shipping_threshold_minor" bigint,
	"fee_collection_mode" "delivery_fee_collection_mode" DEFAULT 'included_in_order' NOT NULL,
	"estimated_eta" text DEFAULT '' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "delivery_rates_store_id_id_uq" UNIQUE("store_id","id"),
	CONSTRAINT "delivery_rates_fee_check" CHECK ("delivery_rates"."fee_minor" >= 0),
	CONSTRAINT "delivery_rates_threshold_check" CHECK ("delivery_rates"."free_shipping_threshold_minor" IS NULL OR "delivery_rates"."free_shipping_threshold_minor" >= 0),
	CONSTRAINT "delivery_rates_version_check" CHECK ("delivery_rates"."version" >= 1)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "store_delivery_settings" (
	"store_id" uuid PRIMARY KEY NOT NULL,
	"pickup_enabled" boolean DEFAULT true NOT NULL,
	"pickup_instructions" text DEFAULT '' NOT NULL,
	"allow_staff_manual_override" boolean DEFAULT false NOT NULL,
	"fallback_flat_fee_minor" bigint DEFAULT 0 NOT NULL,
	"fallback_currency" "currency" DEFAULT 'USD' NOT NULL,
	"default_provider_id" uuid,
	"default_rate_id" uuid,
	"quote_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "store_delivery_settings_fallback_fee_check" CHECK ("store_delivery_settings"."fallback_flat_fee_minor" >= 0),
	CONSTRAINT "store_delivery_settings_quote_version_check" CHECK ("store_delivery_settings"."quote_version" >= 1),
	CONSTRAINT "store_delivery_settings_default_pair_check" CHECK ("store_delivery_settings"."default_rate_id" IS NULL OR "store_delivery_settings"."default_provider_id" IS NOT NULL)
);--> statement-breakpoint
ALTER TABLE "order_drafts" DROP CONSTRAINT IF EXISTS "order_drafts_totals_check";--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_totals_check";--> statement-breakpoint
ALTER TABLE "delivery_zones" ADD COLUMN IF NOT EXISTS "currency" "currency";--> statement-breakpoint
ALTER TABLE "delivery_zones" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "courier_payable_fee_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "fulfillment_mode" "order_fulfillment_mode" DEFAULT 'delivery' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_provider_id" uuid;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_rate_id" uuid;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_zone_id" uuid;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_rate_version" integer;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_quote_version" integer;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_fee_collection_mode" "delivery_fee_collection_mode" DEFAULT 'included_in_order' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "delivery_fee_source" text DEFAULT 'store_fallback' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "free_shipping_override" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_drafts" ADD COLUMN IF NOT EXISTS "manual_delivery_fee_minor" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "fulfillment_mode" "order_fulfillment_mode" DEFAULT 'delivery' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_provider_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_provider_code" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_provider_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_provider_name_km" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_name_km" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_zone_name" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_version" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_quote_version" integer;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_currency" "currency";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_rate_amount_minor" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_free_shipping_threshold_minor" bigint;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_fee_collection_mode" "delivery_fee_collection_mode" DEFAULT 'included_in_order' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_fee_source" text DEFAULT 'store_fallback' NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "courier_payable_fee_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "tracking_number" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "tracking_url" text;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "delivery_providers" ADD CONSTRAINT "delivery_providers_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_provider_store_fk" FOREIGN KEY ("store_id","provider_id") REFERENCES "public"."delivery_providers"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "delivery_rates" ADD CONSTRAINT "delivery_rates_zone_store_fk" FOREIGN KEY ("store_id","zone_id") REFERENCES "public"."delivery_zones"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "store_delivery_settings" ADD CONSTRAINT "store_delivery_settings_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "store_delivery_settings" ADD CONSTRAINT "store_delivery_settings_def_prov_fk" FOREIGN KEY ("store_id","default_provider_id") REFERENCES "public"."delivery_providers"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "store_delivery_settings" ADD CONSTRAINT "store_delivery_settings_def_rate_fk" FOREIGN KEY ("store_id","default_rate_id") REFERENCES "public"."delivery_rates"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "delivery_providers_store_preset_active_uidx" ON "delivery_providers" USING btree ("store_id","code") WHERE "delivery_providers"."code" <> 'custom' AND "delivery_providers"."archived_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_providers_store_active_sort_idx" ON "delivery_providers" USING btree ("store_id","active","sort_order");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_providers_store_archived_idx" ON "delivery_providers" USING btree ("store_id","archived_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_rates_store_provider_sort_idx" ON "delivery_rates" USING btree ("store_id","provider_id","active","sort_order");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_rates_store_zone_idx" ON "delivery_rates" USING btree ("store_id","zone_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_rates_store_archived_idx" ON "delivery_rates" USING btree ("store_id","archived_at");--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_provider_store_fk" FOREIGN KEY ("store_id","delivery_provider_id") REFERENCES "public"."delivery_providers"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_rate_store_fk" FOREIGN KEY ("store_id","delivery_rate_id") REFERENCES "public"."delivery_rates"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_zone_store_fk" FOREIGN KEY ("store_id","delivery_zone_id") REFERENCES "public"."delivery_zones"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "orders" ADD CONSTRAINT "orders_provider_store_fk" FOREIGN KEY ("store_id","delivery_provider_id") REFERENCES "public"."delivery_providers"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "orders" ADD CONSTRAINT "orders_rate_store_fk" FOREIGN KEY ("store_id","delivery_rate_id") REFERENCES "public"."delivery_rates"("store_id","id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_zones_store_archived_idx" ON "delivery_zones" USING btree ("store_id","archived_at");--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "order_drafts" ADD CONSTRAINT "order_drafts_totals_check" CHECK ("order_drafts"."subtotal_minor" >= 0 AND "order_drafts"."delivery_fee_minor" >= 0 AND "order_drafts"."courier_payable_fee_minor" >= 0 AND ("order_drafts"."manual_delivery_fee_minor" IS NULL OR "order_drafts"."manual_delivery_fee_minor" >= 0) AND "order_drafts"."total_minor" >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "orders" ADD CONSTRAINT "orders_totals_check" CHECK ("orders"."subtotal_minor" >= 0 AND "orders"."delivery_fee_minor" >= 0 AND "orders"."discount_minor" >= 0 AND "orders"."total_minor" >= 0 AND "orders"."courier_payable_fee_minor" >= 0 AND ("orders"."delivery_rate_amount_minor" IS NULL OR "orders"."delivery_rate_amount_minor" >= 0));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
UPDATE "delivery_zones" AS dz
SET "currency" = s."currency"
FROM "stores" AS s
WHERE dz."store_id" = s."id" AND dz."currency" IS NULL;--> statement-breakpoint
INSERT INTO "store_delivery_settings" (
	"store_id",
	"pickup_enabled",
	"pickup_instructions",
	"allow_staff_manual_override",
	"fallback_flat_fee_minor",
	"fallback_currency",
	"quote_version"
)
SELECT
	s."id",
	true,
	'',
	false,
	CASE
		WHEN (s."payment_config_json"->>'deliveryFeeMinor') ~ '^[0-9]+$'
		THEN GREATEST(0, (s."payment_config_json"->>'deliveryFeeMinor')::bigint)
		ELSE 0
	END,
	s."currency",
	1
FROM "stores" AS s
ON CONFLICT ("store_id") DO NOTHING;--> statement-breakpoint
DO $$
DECLARE
	rec RECORD;
	created_provider_id uuid;
	first_rate_id uuid;
BEGIN
	FOR rec IN
		SELECT DISTINCT dz."store_id", s."currency"
		FROM "delivery_zones" AS dz
		INNER JOIN "stores" AS s ON s."id" = dz."store_id"
		WHERE dz."archived_at" IS NULL
			AND NOT EXISTS (
				SELECT 1 FROM "delivery_providers" AS dp WHERE dp."store_id" = dz."store_id"
			)
	LOOP
		INSERT INTO "delivery_providers" (
			"store_id",
			"code",
			"name",
			"name_km",
			"description",
			"supports_cod",
			"sort_order",
			"active"
		)
		VALUES (
			rec."store_id",
			'custom',
			'Standard delivery',
			'ដឹកជញ្ជូនស្តង់ដារ',
			'Migrated from legacy delivery zones',
			true,
			0,
			true
		)
		RETURNING "id" INTO created_provider_id;

		INSERT INTO "delivery_rates" (
			"store_id",
			"provider_id",
			"zone_id",
			"name",
			"name_km",
			"currency",
			"fee_minor",
			"free_shipping_threshold_minor",
			"fee_collection_mode",
			"estimated_eta",
			"version",
			"sort_order",
			"active"
		)
		SELECT
			dz."store_id",
			created_provider_id,
			dz."id",
			dz."name",
			dz."name_km",
			COALESCE(dz."currency", rec."currency"),
			dz."fee_minor",
			dz."free_shipping_threshold_minor",
			'included_in_order',
			'',
			1,
			dz."sort_order",
			dz."active"
		FROM "delivery_zones" AS dz
		WHERE dz."store_id" = rec."store_id" AND dz."archived_at" IS NULL
		ORDER BY dz."sort_order" ASC, dz."created_at" ASC;

		SELECT dr."id" INTO first_rate_id
		FROM "delivery_rates" AS dr
		WHERE dr."store_id" = rec."store_id"
			AND dr."provider_id" = created_provider_id
			AND dr."active" = true
		ORDER BY dr."sort_order" ASC, dr."created_at" ASC
		LIMIT 1;

		IF first_rate_id IS NOT NULL THEN
			UPDATE "store_delivery_settings"
			SET
				"default_provider_id" = created_provider_id,
				"default_rate_id" = first_rate_id,
				"updated_at" = now()
			WHERE "store_id" = rec."store_id"
				AND "default_provider_id" IS NULL;
		END IF;
	END LOOP;
END $$;--> statement-breakpoint
UPDATE "orders" AS o
SET
	"delivery_zone_name" = dz."name",
	"delivery_rate_currency" = COALESCE(o."delivery_rate_currency", dz."currency", o."currency"),
	"delivery_rate_amount_minor" = COALESCE(o."delivery_rate_amount_minor", o."delivery_fee_minor"),
	"delivery_free_shipping_threshold_minor" = COALESCE(o."delivery_free_shipping_threshold_minor", dz."free_shipping_threshold_minor"),
	"delivery_fee_source" = CASE WHEN o."delivery_fee_source" = 'store_fallback' THEN 'zone' ELSE o."delivery_fee_source" END
FROM "delivery_zones" AS dz
WHERE o."delivery_zone_id" = dz."id"
	AND o."store_id" = dz."store_id"
	AND o."delivery_zone_name" IS NULL;--> statement-breakpoint
UPDATE "orders"
SET
	"delivery_rate_currency" = COALESCE("delivery_rate_currency", "currency"),
	"delivery_rate_amount_minor" = COALESCE("delivery_rate_amount_minor", "delivery_fee_minor")
WHERE "delivery_rate_currency" IS NULL OR "delivery_rate_amount_minor" IS NULL;
