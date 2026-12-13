ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_code" "entitlement_plan";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_cycle" "subscription_billing_cycle";--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_duration_days" integer;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_no_expiry" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "assigned_plan_applied_at" timestamp with time zone;--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "users" ADD CONSTRAINT "users_assigned_plan_duration_check" CHECK ("users"."assigned_plan_duration_days" IS NULL OR "users"."assigned_plan_duration_days" BETWEEN 1 AND 3650);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
