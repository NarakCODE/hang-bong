import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  HydrationBoundary,
  QueryClientProvider,
  dehydrate,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"

import { QueryProvider } from "@/components/providers/query-provider"
import { clientReads } from "@/lib/api/client-reads"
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

test("GET /api/proxy, clientReads parallel GETs, and HydrationBoundary hydrate SSR cleanly", async () => {
  const headersStub = (await import("next/headers")) as unknown as {
    __resetCookies: () => void
    __seedCookie: (name: string, value: string) => void
  }
  const { GET } = await import("@/app/api/proxy/[...path]/route")
  const storeId = "11111111-1111-4111-8111-111111111111"
  const impId = "22222222-2222-4222-8222-222222222222"

  headersStub.__resetCookies()
  const unauthRes = await GET(
    new Request(`http://localhost:3000/api/proxy/stores/${storeId}/categories`),
    { params: Promise.resolve({ path: ["stores", storeId, "categories"] }) }
  )
  assert.equal(unauthRes.status, 401)

  headersStub.__seedCookie("hb_session", "test.jwt.token")
  const badRoot = await GET(
    new Request("http://localhost:3000/api/proxy/auth/me"),
    { params: Promise.resolve({ path: ["auth", "me"] }) }
  )
  assert.equal(badRoot.status, 400)

  const seen: Array<{ method: string; url: string; imp: string | null }> = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async (input, init) => {
    const url = String(input)
    const headers = new Headers(init?.headers)
    seen.push({
      method: init?.method ?? "GET",
      url,
      imp: headers.get("x-impersonation-session"),
    })
    if (url.includes("/categories")) {
      return Response.json({
        data: [
          {
            id: "33333333-3333-4333-8333-333333333333",
            name: "Drinks",
            nameKm: "",
            active: true,
            sortOrder: 0,
            createdAt: "2026-12-08T00:00:00.000Z",
            updatedAt: "2026-12-08T00:00:00.000Z",
          },
        ],
      })
    }
    return Response.json({ data: [] })
  }) as typeof fetch

  try {
    const proxied = await GET(
      new Request(`http://localhost:3000/api/proxy/stores/${storeId}/categories`, {
        headers: { "x-impersonation-session": impId },
      }),
      { params: Promise.resolve({ path: ["stores", storeId, "categories"] }) }
    )
    assert.equal(proxied.status, 200)
    assert.equal(seen[0]?.method, "GET")
    assert.equal(seen[0]?.imp, impId)
    assert.match(seen[0]?.url ?? "", new RegExp(`/api/v1/stores/${storeId}/categories$`))

    seen.length = 0
    const [cats, members] = await Promise.all([
      clientReads.listCategories(storeId, { impersonationSessionId: impId }),
      clientReads.listMembers(storeId),
    ])
    assert.equal(cats.ok, true)
    assert.equal(members.ok, true)
    assert.deepEqual(
      seen.map((entry) => [entry.method, entry.url]),
      [
        ["GET", `/api/proxy/stores/${storeId}/categories`],
        ["GET", `/api/proxy/stores/${storeId}/members`],
      ]
    )

    const serverQc = makeServerQueryClient()
    const scope = createMerchantScope({ principalId: "u1", storeId })
    const key = queryKeys.categories(scope)
    if (cats.ok) serverQc.setQueryData(key, cats.data)
    const dehydrated = dehydrate(serverQc)

    function HydratedProbe() {
      const { data } = useQuery({
        queryKey: key,
        queryFn: async (): Promise<Array<{ name: string }>> => [],
      })
      return React.createElement("span", null, data?.[0]?.name ?? "empty")
    }
    const clientQc = makeServerQueryClient()
    const html = renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client: clientQc },
        React.createElement(
          HydrationBoundary,
          { state: dehydrated },
          React.createElement(HydratedProbe)
        )
      )
    )
    assert.match(html, /Drinks/)
    serverQc.clear()
    clientQc.clear()
  } finally {
    globalThis.fetch = originalFetch
    headersStub.__resetCookies()
  }
})
