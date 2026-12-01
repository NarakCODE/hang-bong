import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { buildPoolConfig } from "../src/client.js"

describe("buildPoolConfig", () => {
  it("uses low-memory pool and timeout defaults when env vars are unset", () => {
    const prevMax = process.env.DATABASE_POOL_MAX
    const prevStmt = process.env.DATABASE_STATEMENT_TIMEOUT_MS
    const prevIdleTx = process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS
    delete process.env.DATABASE_POOL_MAX
    delete process.env.DATABASE_STATEMENT_TIMEOUT_MS
    delete process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS
    try {
      const cfg = buildPoolConfig("postgres://user:pass@localhost:5432/hangbong")
      assert.equal(cfg.max, 5)
      assert.equal(cfg.idleTimeoutMillis, 15_000)
      assert.equal(cfg.connectionTimeoutMillis, 5_000)
      assert.equal(cfg.statement_timeout, 30_000)
      assert.equal(cfg.idle_in_transaction_session_timeout, 30_000)
    } finally {
      if (prevMax !== undefined) process.env.DATABASE_POOL_MAX = prevMax
      if (prevStmt !== undefined)
        process.env.DATABASE_STATEMENT_TIMEOUT_MS = prevStmt
      if (prevIdleTx !== undefined)
        process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS = prevIdleTx
    }
  })

  it("honors DATABASE_POOL_MAX and explicit timeout overrides including 0", () => {
    const prevMax = process.env.DATABASE_POOL_MAX
    const prevStmt = process.env.DATABASE_STATEMENT_TIMEOUT_MS
    const prevIdleTx = process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS
    process.env.DATABASE_POOL_MAX = "3"
    process.env.DATABASE_STATEMENT_TIMEOUT_MS = "0"
    process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS = "10000"
    try {
      const cfg = buildPoolConfig("postgres://user:pass@localhost:5432/hangbong")
      assert.equal(cfg.max, 3)
      assert.equal("statement_timeout" in cfg, false)
      assert.equal(cfg.idle_in_transaction_session_timeout, 10_000)
    } finally {
      if (prevMax === undefined) delete process.env.DATABASE_POOL_MAX
      else process.env.DATABASE_POOL_MAX = prevMax
      if (prevStmt === undefined)
        delete process.env.DATABASE_STATEMENT_TIMEOUT_MS
      else process.env.DATABASE_STATEMENT_TIMEOUT_MS = prevStmt
      if (prevIdleTx === undefined)
        delete process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS
      else process.env.DATABASE_IDLE_IN_TX_TIMEOUT_MS = prevIdleTx
    }
  })
})
