ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "notes" text;
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "profile_customized" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customers_store_archived_updated_idx" ON "customers" USING btree ("store_id","archived_at","updated_at" DESC NULLS LAST);
