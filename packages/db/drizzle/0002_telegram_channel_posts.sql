ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "telegram_channel_id" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "telegram_channel_chat_id" text;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "telegram_channel_message_id" bigint;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "telegram_channel_has_photo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN IF NOT EXISTS "telegram_channel_posted_at" timestamp with time zone;
