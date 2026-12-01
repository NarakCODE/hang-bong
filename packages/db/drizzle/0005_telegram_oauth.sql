ALTER TYPE "public"."oauth_provider" ADD VALUE IF NOT EXISTS 'telegram';--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD COLUMN IF NOT EXISTS "username" text;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD COLUMN IF NOT EXISTS "external_user_id" text;
