ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "signup_country_code" text;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "country_code" text DEFAULT 'KH' NOT NULL;
