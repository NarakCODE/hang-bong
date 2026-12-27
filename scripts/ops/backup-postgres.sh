#!/usr/bin/env bash
# Daily production Postgres backup. Runs on the VPS host from cron; see deploy/CUTOVER.md section 6.
#
# 1. Dumps the database, then reads the whole dump back to prove it is complete.
# 2. Uploads it to a private S3-compatible bucket (Cloudflare R2), downloads it again and compares checksums.
# 3. Keeps the newest dumps on the server and one per weekday in the bucket.
# 4. Sends a Telegram alert if any step fails.
#
# The bucket holds seven fixed names (…/1-Mon.dump to …/7-Sun.dump), each replaced a week later.
# Nothing is ever deleted by age, so if backups stop working the last good ones stay in the bucket.
#
# Settings come from BACKUP_ENV_FILE, which must stay separate from the stack's .env:
# the containers load that file and must not see the backup credentials.
set -Eeuo pipefail
umask 077
export LC_ALL=C

STACK_DIR="${STACK_DIR:-/opt/hangbong}"
BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-$STACK_DIR/backup.env}"
BACKUP_DIR="${BACKUP_DIR:-$STACK_DIR/backups/daily}"
KEEP_LOCAL="${KEEP_LOCAL:-7}"

STEP="starting"
PARTIAL=""
DOWNLOADED=""

log() { printf '%s [backup-postgres] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }

# Reads one KEY=value without executing the file.
read_env() {
  local file="$1" key="$2" value=""
  [[ -r "$file" ]] || return 0
  value="$(sed -n "s/^${key}=//p" "$file" | tail -n 1 | tr -d '\r')"
  value="${value#[\"\']}"
  printf '%s' "${value%[\"\']}"
}

# The bot token goes through stdin so it never shows in the process list.
send_alert() {
  local token chat_id
  token="$(read_env "$STACK_DIR/.env" TELEGRAM_NOTIFY_BOT_TOKEN)"
  chat_id="$(read_env "$STACK_DIR/.env" TELEGRAM_NOTIFY_CHAT_ID)"
  if [[ -z "$token" || -z "$chat_id" ]]; then
    log "No Telegram alert sent: TELEGRAM_NOTIFY_* is not set in $STACK_DIR/.env"
    return 0
  fi
  curl -fsS --max-time 15 -o /dev/null -K - \
    --data-urlencode "chat_id=$chat_id" \
    --data-urlencode "text=$1" <<<"url = \"${TELEGRAM_API_BASE_URL:-https://api.telegram.org}/bot${token}/sendMessage\"" ||
    log "Telegram alert could not be sent"
}

on_exit() {
  local status=$?
  trap - EXIT
  [[ -z "$PARTIAL" ]] || rm -f -- "$PARTIAL"
  [[ -z "$DOWNLOADED" ]] || rm -f -- "$DOWNLOADED"
  if ((status != 0)); then
    log "FAILED while $STEP (exit $status)"
    send_alert "❌ HangBong database backup FAILED on $(hostname) while $STEP. Log: /var/log/hangbong-backup.log"
  fi
  exit "$status"
}
trap on_exit EXIT

s3() {
  curl -fsS --max-time 300 --retry 3 --aws-sigv4 "aws:amz:${S3_REGION}:s3" -K - "$@" \
    <<<"user = \"${S3_KEY}:${S3_SECRET}\""
}

pg() { docker compose exec -T postgres "$@"; }

STEP="reading $BACKUP_ENV_FILE"
[[ "$KEEP_LOCAL" =~ ^[1-9][0-9]*$ ]] || { log "KEEP_LOCAL must be 1 or more"; exit 1; }
S3_ENDPOINT="$(read_env "$BACKUP_ENV_FILE" BACKUP_S3_ENDPOINT)"
S3_BUCKET="$(read_env "$BACKUP_ENV_FILE" BACKUP_S3_BUCKET)"
S3_KEY="$(read_env "$BACKUP_ENV_FILE" BACKUP_S3_ACCESS_KEY_ID)"
S3_SECRET="$(read_env "$BACKUP_ENV_FILE" BACKUP_S3_SECRET_ACCESS_KEY)"
S3_REGION="$(read_env "$BACKUP_ENV_FILE" BACKUP_S3_REGION)"
S3_REGION="${S3_REGION:-auto}"
for name in S3_ENDPOINT S3_BUCKET S3_KEY S3_SECRET; do
  [[ -n "${!name}" ]] || { log "Set all BACKUP_S3_* values in $BACKUP_ENV_FILE (missing: $name)"; exit 1; }
done

STEP="preparing $BACKUP_DIR"
mkdir -p "$BACKUP_DIR"
cd "$STACK_DIR"
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || { log "Another backup is still running"; exit 1; }

STEP="dumping the database"
DUMP="$BACKUP_DIR/hangbong_$(date -u +%Y%m%dT%H%M%SZ).dump"
PARTIAL="$DUMP.partial"
# shellcheck disable=SC2016 # expanded inside the container
pg sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' </dev/null >"$PARTIAL"

STEP="checking the dump"
TABLES="$(pg pg_restore -l <"$PARTIAL" | grep -c ' TABLE DATA ')"
pg pg_restore -f /dev/null <"$PARTIAL"
mv -- "$PARTIAL" "$DUMP"
PARTIAL=""

STEP="uploading to the backup bucket"
OBJECT_URL="${S3_ENDPOINT%/}/$S3_BUCKET/hangbong-pg/$(date -u +%u-%a).dump"
s3 -o /dev/null -T "$DUMP" "$OBJECT_URL"

STEP="checking the uploaded copy"
DOWNLOADED="$DUMP.downloaded"
s3 -o "$DOWNLOADED" "$OBJECT_URL"
cmp -- "$DUMP" "$DOWNLOADED"

STEP="removing old dumps from the server"
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'hangbong_*.dump' | sort | head -n "-$KEEP_LOCAL" |
  while IFS= read -r old; do rm -f -- "$old"; done

log "OK: $(basename "$DUMP"), $TABLES tables, $(stat -c %s "$DUMP") bytes, uploaded as ${OBJECT_URL##*/}"
