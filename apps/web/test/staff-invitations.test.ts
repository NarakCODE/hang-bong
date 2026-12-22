import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import LoginPage from "@/app/login/page"
import SignupPage from "@/app/signup/page"
import { InviteScreen } from "@/components/auth/invite-screen"
import type { InvitationPreview } from "@/lib/api/schemas"
import {
  inviteTokenFromPath,
  resolvePostAuthDestination,
  safeNextPath,
} from "@/lib/models/access"
import { invitationExpiryLabel, openInvitations } from "@/lib/models/invitation"
import { __resetCookies } from "./stubs/next-headers"

// Low entropy on purpose, so the secret scanner does not mistake it for a key.
const TOKEN = "invite-invite-invite"
const PATH = `/invite/${TOKEN}`
const PREVIEW: InvitationPreview = {
  storeName: "Roast Co",
  inviterName: "Sokha",
  email: "staff@example.test",
  role: "cashier",
  expiresAt: "2026-12-29T03:00:00.000Z",
  status: "pending",
}

test("signing in or up from an invitation returns to it before store setup", () => {
  assert.equal(safeNextPath(PATH), PATH)
  assert.equal(inviteTokenFromPath(PATH), TOKEN)
  assert.equal(inviteTokenFromPath("/invite/short"), null)
  assert.equal(inviteTokenFromPath(`${PATH}/extra/path`), null)
  const newUser = {
    platformRole: "user" as const,
    mfaEnabled: false,
    amr: ["pwd"],
    onboardingComplete: false,
  }
  assert.equal(resolvePostAuthDestination({ ...newUser, nextPath: PATH }), PATH)
  assert.equal(
    resolvePostAuthDestination({ ...newUser, nextPath: "/dashboard" }),
    "/onboarding"
  )
})

test("pending invitations hide accepted ones and older duplicates", () => {
  const row = (id: string, email: string, createdAt: string, accepted = false) => ({
    id,
    email,
    role: "cashier" as const,
    expiresAt: createdAt,
    acceptedAt: accepted ? createdAt : null,
    createdAt,
  })
  const open = openInvitations([
    row("1", "a@x.test", "2026-12-01T00:00:00.000Z"),
    row("2", "A@x.test", "2026-12-03T00:00:00.000Z"),
    row("3", "b@x.test", "2026-12-04T00:00:00.000Z"),
    row("4", "c@x.test", "2026-12-05T00:00:00.000Z", true),
  ])
  assert.deepEqual(
    open.map((item) => item.id),
    ["3", "2"]
  )
  const expires = "2026-12-28T18:00:00.000Z"
  assert.equal(
    invitationExpiryLabel(expires, Date.parse("2026-12-22T00:00:00Z")),
    "Expires 29 Dec"
  )
  assert.equal(
    invitationExpiryLabel(expires, Date.parse("2026-12-30T00:00:00Z")),
    "Expired"
  )
})

test("InviteScreen offers the action that fits who is signed in", () => {
  const render = (
    invitation: InvitationPreview | null,
    account: { email: string | null; displayName: string } | null
  ) =>
    renderToStaticMarkup(
      createElement(InviteScreen, { token: TOKEN, invitation, account })
    )
  const next = encodeURIComponent(PATH)

  const signedOut = render(PREVIEW, null)
  assert.match(signedOut, /Join Roast Co/)
  assert.ok(signedOut.includes(`href="/signup?next=${next}"`))
  assert.ok(signedOut.includes(`href="/login?next=${next}"`))

  const match = render(PREVIEW, { email: "Staff@example.test", displayName: "S" })
  assert.match(match, /Join store/)
  assert.doesNotMatch(match, /Switch account/)

  const other = render(PREVIEW, { email: "me@example.test", displayName: "Me" })
  assert.match(other, /signed in as me@example\.test/)
  assert.match(other, /Switch account/)
  assert.doesNotMatch(other, /Join store/)

  assert.match(render({ ...PREVIEW, status: "expired" }, null), /has expired/)
  assert.match(render({ ...PREVIEW, status: "accepted" }, null), /already accepted/)
  assert.match(render(null, null), /no longer works/)
})

test("sign-in and sign-up pages prefill the invited email", async () => {
  const originalFetch = globalThis.fetch
  __resetCookies()
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    Response.json({
      data: String(input).includes("/api/v1/invitations/")
        ? PREVIEW
        : { google: false },
    })) as typeof fetch
  try {
    for (const Page of [LoginPage, SignupPage]) {
      const html = renderToStaticMarkup(
        await Page({ searchParams: Promise.resolve({ next: PATH }) })
      )
      assert.match(html, /value="staff@example\.test"/)
      assert.match(html, /to join\s+Roast Co/)
    }
  } finally {
    globalThis.fetch = originalFetch
    __resetCookies()
  }
})
