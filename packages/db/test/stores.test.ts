import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"

import { stores } from "../src/schema.js"

describe("store soft delete schema & migration", () => {
  it("exposes deletedAt column on stores table", () => {
    assert.ok(stores.deletedAt)
    assert.equal(stores.deletedAt.name, "deleted_at")
  })

  it("registers 0011_store_soft_delete idempotent migration in journal", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0011_store_soft_delete.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 11)
    assert.ok(entry)
    assert.equal(entry.tag, "0011_store_soft_delete")
    assert.equal(entry.when, 1795960000000)

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(
      migrationSql,
      /ALTER TABLE "stores" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;/
    )
    assert.match(migrationSql, /DROP INDEX IF EXISTS "stores_slug_uidx";/)
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX IF NOT EXISTS "stores_slug_active_uidx"[\s\S]*ON "stores" USING btree \("slug"\)[\s\S]*WHERE \("deleted_at" IS NULL\);/
    )
  })
})
