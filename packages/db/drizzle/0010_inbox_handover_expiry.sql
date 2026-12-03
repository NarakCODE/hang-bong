ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "automation_pause_expires_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "messages_store_created_at_idx" ON "messages" USING btree ("store_id", "created_at");
