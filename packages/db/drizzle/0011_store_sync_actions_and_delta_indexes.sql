-- Migration 0011: Linear-inspired two-stage delta sync log & composite delta indexes
-- Additive, idempotent migration on top of 0010_growth_and_omnichannel.sql

CREATE INDEX IF NOT EXISTS "orders_store_updated_id_idx"
  ON "orders" ("store_id", "updated_at" ASC, "id" ASC);

CREATE INDEX IF NOT EXISTS "products_store_updated_id_idx"
  ON "products" ("store_id", "updated_at" ASC, "id" ASC);

CREATE TABLE IF NOT EXISTS "store_sync_actions" (
  "seq" bigserial PRIMARY KEY NOT NULL,
  "store_id" uuid NOT NULL REFERENCES "stores"("id") ON DELETE cascade,
  "entity_type" text NOT NULL,
  "entity_id" uuid NOT NULL,
  "op" text NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "store_sync_actions_store_seq_idx"
  ON "store_sync_actions" ("store_id", "seq" ASC);

CREATE INDEX IF NOT EXISTS "store_sync_actions_occurred_at_idx"
  ON "store_sync_actions" ("occurred_at" ASC);
