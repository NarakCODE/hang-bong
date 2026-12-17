ALTER TABLE "stores"
  ADD COLUMN IF NOT EXISTS "print_config_json" jsonb NOT NULL DEFAULT '{"defaultPaperSize":"80mm","defaultParcelLabelSize":"100x150","defaultDocumentType":"receipt","autoPrint80mmOnPaid":false,"hidePricesOnParcelLabel":false,"showStoreLogo":true,"showTrackingQr":true,"locale":"en","headerText":"","footerTextEn":"Thank you for your order.","footerTextKm":"អរគុណសម្រាប់ការបញ្ជាទិញរបស់អ្នក។"}'::jsonb;
--> statement-breakpoint
ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "print_count" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "printed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "parcel_label_print_count" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "parcel_label_printed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "receipt_print_count" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "receipt_printed_at" timestamp with time zone,
  ADD COLUMN IF NOT EXISTS "last_printed_by_user_id" uuid REFERENCES "users"("id") ON DELETE SET NULL;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_print_counts_check'
  ) THEN
    ALTER TABLE "orders"
      ADD CONSTRAINT "orders_print_counts_check"
      CHECK ("print_count" >= 0 AND "parcel_label_print_count" >= 0 AND "receipt_print_count" >= 0);
  END IF;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_store_parcel_printed_idx"
  ON "orders" ("store_id", "parcel_label_printed_at", "created_at" DESC);
