#!/usr/bin/env sh
set -eu

echo "[hangbong-api] Running database migrations..."
node /app/packages/db/dist/migrate.js

if [ "${SEED_ON_BOOT:-false}" = "true" ]; then
  echo "[hangbong-api] Running idempotent seed..."
  node /app/packages/db/dist/seed.js
fi

echo "[hangbong-api] Starting API server..."
exec node /app/apps/api/dist/index.js
