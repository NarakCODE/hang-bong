import assert from "node:assert/strict"
import test from "node:test"

import { ensureSystemCaCertificates, type SystemCaTlsApi } from "@/lib/system-ca"

test("ensureSystemCaCertificates merges default and system CAs without duplicates", () => {
  let applied: readonly string[] | undefined
  const mockTls: SystemCaTlsApi = {
    getCACertificates(type) {
      if (type === "default") return ["ca-a", "ca-b"]
      if (type === "system") return ["ca-b", "ca-sys"]
      return []
    },
    setDefaultCACertificates(certs) {
      applied = certs
    },
  }

  const changed = ensureSystemCaCertificates(mockTls, { force: true })
  assert.equal(changed, true)
  assert.deepEqual(applied, ["ca-a", "ca-b", "ca-sys"])

  const secondCall = ensureSystemCaCertificates(mockTls)
  assert.equal(secondCall, false)
})

test("ensureSystemCaCertificates returns false gracefully when APIs are unavailable", () => {
  assert.equal(ensureSystemCaCertificates({}, { force: true }), false)
})
