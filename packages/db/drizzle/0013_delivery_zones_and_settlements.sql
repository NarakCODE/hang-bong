CREATE TABLE IF NOT EXISTS "delivery_zones" (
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
	CONSTRAINT "delivery_zones_fee_check" CHECK ("delivery_zones"."fee_minor" >= 0),
	CONSTRAINT "delivery_zones_threshold_check" CHECK ("delivery_zones"."free_shipping_threshold_minor" IS NULL OR "delivery_zones"."free_shipping_threshold_minor" >= 0)
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "settlement_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"settlement_date" date NOT NULL,
	"currency" "currency" NOT NULL,
	"payment_method" text NOT NULL,
	"gross_minor" bigint DEFAULT 0 NOT NULL,
	"refund_minor" bigint DEFAULT 0 NOT NULL,
	"net_minor" bigint DEFAULT 0 NOT NULL,
	"tx_count" integer DEFAULT 0 NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "delivery_zones" ADD CONSTRAINT "delivery_zones_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_delivery_zone_id_delivery_zones_id_fk" FOREIGN KEY ("delivery_zone_id") REFERENCES "public"."delivery_zones"("id") ON DELETE set null ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "settlement_logs" ADD CONSTRAINT "settlement_logs_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "delivery_zones_store_active_sort_idx" ON "delivery_zones" USING btree ("store_id", "active", "sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "settlement_logs_store_date_cur_method_uidx" ON "settlement_logs" USING btree ("store_id", "settlement_date", "currency", "payment_method");
