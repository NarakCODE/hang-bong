CREATE TABLE IF NOT EXISTS "customer_labels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL REFERENCES "public"."stores"("id") ON DELETE restrict,
	"name" text NOT NULL,
	"color" text DEFAULT 'blue' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_labels_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_labels_store_name_lower_uidx" ON "customer_labels" USING btree ("store_id", lower("name"));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_label_assignments" (
	"store_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"label_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_label_assignments_pk" PRIMARY KEY("customer_id","label_id")
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "customer_label_assignments" ADD CONSTRAINT "customer_label_assignments_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "customer_label_assignments" ADD CONSTRAINT "customer_label_assignments_label_store_fk" FOREIGN KEY ("store_id","label_id") REFERENCES "public"."customer_labels"("store_id","id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_label_assignments_store_label_idx" ON "customer_label_assignments" USING btree ("store_id","label_id","customer_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_broadcasts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL REFERENCES "public"."stores"("id") ON DELETE restrict,
	"created_by_user_id" uuid REFERENCES "public"."users"("id") ON DELETE set null,
	"title" text NOT NULL,
	"message_text" text NOT NULL,
	"photo_url" text,
	"cta_label" text,
	"cta_url" text,
	"audience_mode" text NOT NULL,
	"include_label_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exclude_label_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"total_recipients" integer DEFAULT 0 NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_broadcasts_store_id_id_uq" UNIQUE("store_id","id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_broadcasts_store_created_idx" ON "customer_broadcasts" USING btree ("store_id","created_at" DESC NULLS LAST,"id" DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_broadcast_recipients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"store_id" uuid NOT NULL,
	"broadcast_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"external_user_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"provider_message_id" text,
	"error_message" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_broadcast_recipients_broadcast_customer_uq" UNIQUE("broadcast_id","customer_id")
);
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "customer_broadcast_recipients" ADD CONSTRAINT "customer_broadcast_recipients_broadcast_store_fk" FOREIGN KEY ("store_id","broadcast_id") REFERENCES "public"."customer_broadcasts"("store_id","id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
DO $$ BEGIN
	ALTER TABLE "customer_broadcast_recipients" ADD CONSTRAINT "customer_broadcast_recipients_cust_store_fk" FOREIGN KEY ("store_id","customer_id") REFERENCES "public"."customers"("store_id","id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_broadcast_recipients_store_broadcast_status_idx" ON "customer_broadcast_recipients" USING btree ("store_id","broadcast_id","status");
