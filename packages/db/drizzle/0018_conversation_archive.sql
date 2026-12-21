ALTER TABLE "conversations"
  ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_store_archived_status_last_msg_idx"
  ON "conversations" ("store_id", "archived_at", "status", "last_message_at" DESC, "id" DESC);
