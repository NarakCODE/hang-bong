DO $$ BEGIN
	ALTER TYPE "public"."message_type" ADD VALUE IF NOT EXISTS 'audio';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
