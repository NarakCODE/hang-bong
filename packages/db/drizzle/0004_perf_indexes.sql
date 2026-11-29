CREATE INDEX IF NOT EXISTS "store_members_user_idx" ON "store_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "order_items_order_idx" ON "order_items" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "orders_store_created_id_idx" ON "orders" USING btree ("store_id", "created_at" DESC, "id" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "digital_stock_items_delivered_order_idx" ON "digital_stock_items" USING btree ("delivered_order_id") WHERE "digital_stock_items"."delivered_order_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "platform_audit_logs_created_id_idx" ON "platform_audit_logs" USING btree ("created_at" DESC, "id" DESC);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "password_reset_tokens_expires_at_idx" ON "password_reset_tokens" USING btree ("expires_at");--> statement-breakpoint
DROP INDEX IF EXISTS "oauth_accounts_user_idx";--> statement-breakpoint
DROP INDEX IF EXISTS "stock_reservations_store_status_expires_idx";
