DO $$ BEGIN
	ALTER TYPE "public"."oauth_provider" ADD VALUE IF NOT EXISTS 'facebook';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
