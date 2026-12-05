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

  it("registers soft delete partial unique index in v2.0 0000_init", () => {
    const testDir = dirname(fileURLToPath(import.meta.url))
    const journalPath = resolve(testDir, "../drizzle/meta/_journal.json")
    const sqlPath = resolve(testDir, "../drizzle/0000_init.sql")

    const journal = JSON.parse(readFileSync(journalPath, "utf8")) as {
      entries: Array<{ idx: number; tag: string; when: number }>
    }
    const entry = journal.entries.find((e) => e.idx === 0)
    assert.ok(entry)
    assert.equal(entry.tag, "0000_init")

    const migrationSql = readFileSync(sqlPath, "utf8")
    assert.match(migrationSql, /"deleted_at" timestamp with time zone/)
    assert.match(
      migrationSql,
      /CREATE UNIQUE INDEX "stores_slug_active_uidx" ON "stores" USING btree \("slug"\) WHERE "stores"\."deleted_at" IS NULL;/
    )
  })
})
