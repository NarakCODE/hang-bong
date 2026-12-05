import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { useQueryClient } from "@tanstack/react-query"

import { QueryProvider } from "@/components/providers/query-provider"
import {
  QueryApiError,
  runQueryCall,
  toApiFailure,
  unwrapApiResult,
} from "@/lib/query/api-result"
import { makeServerQueryClient } from "@/lib/query/client"
import {
  resetImpersonationQueries,
  resetPrivateQueries,
} from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import { queryRetryDelay, shouldRetryQuery } from "@/lib/query/policies"
import {
  canonicalFilters,
  createAdminScope,
  createMerchantScope,
  createOpaqueTokenKey,
  isAdminScopeReady,
  isMerchantScopeReady,
} from "@/lib/query/scope"

test("api-result unwraps success, rejects error envelopes, and rethrows Next control errors", async () => {
  assert.deepEqual(unwrapApiResult({ ok: true, data: { id: "1" } }), { id: "1" })

  assert.throws(
    () =>
      unwrapApiResult({
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        message: "Access denied",
      }),
    (err: unknown) =>
      err instanceof QueryApiError &&
      err.status === 403 &&
      err.code === "FORBIDDEN" &&
      err.message === "Access denied"
  )

  assert.throws(
    () =>
      unwrapApiResult({
        ok: false,
        status: 404,
        message: "Payment link not found",
      }),
    (err: unknown) =>
      err instanceof QueryApiError &&
      err.status === 404 &&
      err.code === "NOT_FOUND"
  )

  const redirectError = Object.assign(new Error("NEXT_REDIRECT"), {
    digest: "NEXT_REDIRECT;replace;/session/end;307;",
  })
  await assert.rejects(
    () =>
      runQueryCall(async () => {
        throw redirectError
      }),
    (err: unknown) => err === redirectError
  )

  const failure = toApiFailure(
    new QueryApiError({ status: 422, code: "VALIDATION_ERROR", message: "Bad" })
  )
  assert.deepEqual(failure, {
    ok: false,
    status: 422,
    code: "VALIDATION_ERROR",
    message: "Bad",
  })
})

test("retry policy skips auth/validation/not-found errors and bounds transient retries", () => {
  for (const status of [400, 401, 403, 404, 409, 422]) {
    assert.equal(
      shouldRetryQuery(
        0,
        new QueryApiError({ status, code: "ERR", message: "No retry" })
      ),
      false
    )
  }

  const transient = new QueryApiError({
    status: 503,
    code: "UNAVAILABLE",
    message: "Down",
  })
  assert.equal(shouldRetryQuery(0, transient), true)
  assert.equal(shouldRetryQuery(1, transient), true)
  assert.equal(shouldRetryQuery(2, transient), false)

  const rateLimited = new QueryApiError({
    status: 429,
    code: "RATE_LIMITED",
    message: "Slow down",
    retryAfterMs: 4500,
  })
  assert.equal(queryRetryDelay(0, rateLimited), 4500)
  assert.equal(queryRetryDelay(0, transient), 1000)
  assert.equal(queryRetryDelay(1, transient), 2000)
})

test("query keys isolate stores, principals, impersonation, canonical filters, and opaque tokens", () => {
  const s1 = createMerchantScope({ principalId: "u1", storeId: "store-a" })
  const s2 = createMerchantScope({ principalId: "u1", storeId: "store-b" })
  const s1Imp = createMerchantScope({
    principalId: "u1",
    storeId: "store-a",
    impersonationSessionId: "imp-1",
  })
  const u2 = createMerchantScope({ principalId: "u2", storeId: "store-a" })

  assert.notDeepEqual(queryKeys.orders(s1), queryKeys.orders(s2))
  assert.notDeepEqual(queryKeys.orders(s1), queryKeys.orders(s1Imp))
  assert.notDeepEqual(queryKeys.orders(s1), queryKeys.orders(u2))
  assert.equal(isMerchantScopeReady(s1), true)
  assert.equal(
    isMerchantScopeReady(createMerchantScope({ principalId: "u1", storeId: "" })),
    false
  )

  const a1 = createAdminScope({ principalId: "admin-1" })
  assert.equal(isAdminScopeReady(a1), true)
  assert.notDeepEqual(queryKeys.adminStores(a1), queryKeys.merchantStore(s1))

  assert.deepEqual(
    canonicalFilters({ status: "all", q: "", page: 1, extra: undefined }),
    canonicalFilters({ page: 1, status: "all" })
  )

  const sampleInput = "public-demo-slug-alpha"
  const opaque = createOpaqueTokenKey(sampleInput)
  assert.equal(opaque, createOpaqueTokenKey(`  ${sampleInput}  `))
  assert.ok(!opaque.includes("alpha"))
  assert.notEqual(opaque, createOpaqueTokenKey("public-demo-slug-beta"))
})

test("server QueryClients are isolated per request and private reset preserves public scope", () => {
  const reqA = makeServerQueryClient()
  const reqB = makeServerQueryClient()
  const scopeA = createMerchantScope({ principalId: "u1", storeId: "s1" })
  const publicKey = queryKeys.storefront({ slug: "demo" })

  reqA.setQueryData(queryKeys.store(scopeA), { name: "Secret Store" })
  reqA.setQueryData(publicKey, { slug: "demo" })
  assert.equal(reqB.getQueryData(queryKeys.store(scopeA)), undefined)

  reqA.setQueryData(
    queryKeys.adminKyc(createAdminScope({ principalId: "admin-1" })),
    [{ id: "k1" }]
  )
  resetImpersonationQueries(reqA)
  assert.equal(reqA.getQueryData(queryKeys.store(scopeA)), undefined)
  assert.ok(
    reqA.getQueryData(
      queryKeys.adminKyc(createAdminScope({ principalId: "admin-1" }))
    )
  )

  reqA.setQueryData(queryKeys.store(scopeA), { name: "Secret Store" })
  resetPrivateQueries(reqA)
  assert.equal(reqA.getQueryData(queryKeys.store(scopeA)), undefined)
  assert.equal(
    reqA.getQueryData(
      queryKeys.adminKyc(createAdminScope({ principalId: "admin-1" }))
    ),
    undefined
  )
  assert.deepEqual(reqA.getQueryData(publicKey), { slug: "demo" })
  reqA.clear()
  reqB.clear()
})

test("QueryProvider provides a QueryClient during SSR render", () => {
  function Probe() {
    const client = useQueryClient()
    return React.createElement("span", null, client ? "qc-ok" : "qc-missing")
  }
  const html = renderToStaticMarkup(
    React.createElement(QueryProvider, null, React.createElement(Probe))
  )
  assert.match(html, /qc-ok/)
})
