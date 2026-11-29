import assert from "node:assert/strict"
import { describe, it } from "node:test"

import {
  decodeCursor,
  encodeCursor,
  likeContains,
} from "../../src/lib/cursor.js"

describe("cursor & search helpers", () => {
  it("round-trips valid createdAt + UUID cursors", () => {
    const date = new Date("2026-05-01T12:34:56.789Z")
    const id = "550e8400-e29b-41d4-a716-446655440000"
    const encoded = encodeCursor(date, id)
    const decoded = decodeCursor(encoded)

    assert.ok(decoded)
    assert.equal(decoded.createdAt.toISOString(), date.toISOString())
    assert.equal(decoded.id, id)
  })

  it("rejects malformed cursors, invalid dates, and non-UUID ids", () => {
    assert.equal(decodeCursor(""), null)
    assert.equal(decodeCursor("not-a-valid-cursor"), null)
    const badDate = Buffer.from(
      "not-a-date|550e8400-e29b-41d4-a716-446655440000",
      "utf8"
    ).toString("base64url")
    assert.equal(decodeCursor(badDate), null)
    const badId = Buffer.from(
      "2026-05-01T12:00:00.000Z|not-a-uuid",
      "utf8"
    ).toString("base64url")
    assert.equal(decodeCursor(badId), null)
  })

  it("escapes SQL LIKE metacharacters", () => {
    assert.equal(likeContains("foo"), "%foo%")
    assert.equal(likeContains("100%_test\\x"), "%100\\%\\_test\\\\x%")
  })
})
