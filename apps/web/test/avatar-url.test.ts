import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Avatar } from "@workspace/ui/components/ui/avatar"

import { safeCustomerAvatar } from "@/components/inbox/inbox-utils"
import { mapApiMemberToStaff } from "@/lib/api/mappers"
import {
  getStoreLogoUrl,
  getUserAvatarUrl,
  resolveUserAvatarUrl,
} from "@/lib/hangbong-types"

test("user and customer avatar helpers use dicebear 11.x jonna seeded URLs with safe media precedence", () => {
  assert.equal(
    getStoreLogoUrl("Felix"),
    "https://api.dicebear.com/11.x/glass/svg?seed=Felix"
  )
  assert.equal(
    getStoreLogoUrl("  "),
    "https://api.dicebear.com/11.x/glass/svg?seed=Felix"
  )
  assert.equal(
    getStoreLogoUrl("roast-co"),
    "https://api.dicebear.com/11.x/glass/svg?seed=roast-co"
  )
  assert.equal(
    getUserAvatarUrl("Felix"),
    "https://api.dicebear.com/11.x/jonna/svg?seed=Felix"
  )
  assert.equal(
    getUserAvatarUrl("  Sophea Meas  "),
    "https://api.dicebear.com/11.x/jonna/svg?seed=Sophea%20Meas"
  )
  assert.equal(
    getUserAvatarUrl("   "),
    "https://api.dicebear.com/11.x/jonna/svg?seed=user"
  )
  assert.equal(
    resolveUserAvatarUrl(null, "Felix"),
    "https://api.dicebear.com/11.x/jonna/svg?seed=Felix"
  )
  assert.equal(
    resolveUserAvatarUrl("/media/customers/a.jpg", "Felix"),
    "/api/media/customers/a.jpg"
  )
  assert.equal(
    resolveUserAvatarUrl(
      "https://api.telegram.org/file/bot123456:ABCDEF1234567890abc/photo.jpg",
      "Felix"
    ),
    "https://api.dicebear.com/11.x/jonna/svg?seed=Felix"
  )
  assert.equal(
    safeCustomerAvatar("/media/stores/s1/customers/123-abc.jpg", "Felix"),
    "/api/media/stores/s1/customers/123-abc.jpg"
  )
  assert.equal(
    safeCustomerAvatar(
      "https://api.telegram.org/file/bot123456:ABCDEF1234567890abc/photo.jpg",
      "Felix"
    ),
    undefined
  )
  assert.equal(safeCustomerAvatar("r2:stores/s1/customers/123.jpg"), undefined)
  assert.equal(safeCustomerAvatar(null, "Felix"), undefined)
  assert.equal(safeCustomerAvatar(null), undefined)

  const defaultFallbackHtml = renderToStaticMarkup(
    React.createElement(Avatar, { fallbackText: "Sophea Meas", imageAlt: "Sophea Meas" })
  )
  assert.match(
    defaultFallbackHtml,
    /src="https:\/\/api\.dicebear\.com\/11\.x\/jonna-kids\/svg\?seed=Sophea%20Meas"/
  )
  assert.doesNotMatch(defaultFallbackHtml, />SM</)

  const blankSeedHtml = renderToStaticMarkup(
    React.createElement(Avatar, { fallbackText: "   " })
  )
  assert.match(
    blankSeedHtml,
    /src="https:\/\/api\.dicebear\.com\/11\.x\/jonna-kids\/svg\?seed=Felix"/
  )
})

test("staff member avatars prefer safe record avatarUrl over DiceBear fallback", () => {
  const withPhoto = mapApiMemberToStaff({
    id: "m-1",
    userId: "u-1",
    email: "owner@roastco.shop",
    displayName: "Sok Dara",
    avatarUrl: "/media/users/u-1/avatar.jpg",
    role: "owner",
    telegramLinked: false,
    telegramUsername: null,
    receiveOrderAlerts: true,
    createdAt: "2026-12-08T00:00:00.000Z",
  })
  const googlePhotoMember = mapApiMemberToStaff({
    id: "m-2",
    userId: "u-2",
    email: "manager@roastco.shop",
    displayName: "Bopha Keo",
    avatarUrl: "https://lh3.googleusercontent.com/a/photo",
    role: "manager",
    telegramLinked: false,
    telegramUsername: null,
    receiveOrderAlerts: true,
    createdAt: "2026-12-08T00:00:00.000Z",
  })
  const withoutPhoto = mapApiMemberToStaff({
    id: "m-3",
    userId: "u-3",
    email: "cashier@roastco.shop",
    displayName: "Narin Pich",
    avatarUrl: null,
    role: "cashier",
    telegramLinked: false,
    telegramUsername: null,
    receiveOrderAlerts: true,
    createdAt: "2026-12-08T00:00:00.000Z",
  })

  const customSrc = resolveUserAvatarUrl(withPhoto.avatarUrl, withPhoto.email)
  const googleSrc = resolveUserAvatarUrl(
    googlePhotoMember.avatarUrl,
    googlePhotoMember.email
  )
  const fallbackSrc = resolveUserAvatarUrl(
    withoutPhoto.avatarUrl,
    withoutPhoto.email
  )

  assert.equal(customSrc, "/api/media/users/u-1/avatar.jpg")
  assert.equal(googleSrc, "https://lh3.googleusercontent.com/a/photo")
  assert.doesNotMatch(customSrc, /dicebear/)
  assert.doesNotMatch(googleSrc, /dicebear/)
  assert.match(fallbackSrc, /^https:\/\/api\.dicebear\.com\/11\.x\/jonna\/svg/)

  const customAvatarHtml = renderToStaticMarkup(
    React.createElement(Avatar, {
      src: customSrc,
      fallbackText: withPhoto.name,
      imageAlt: withPhoto.name,
    })
  )
  assert.match(customAvatarHtml, /src="\/api\/media\/users\/u-1\/avatar\.jpg"/)
  assert.doesNotMatch(customAvatarHtml, /dicebear/)
})

test("media proxy serves user avatar keys and rejects private or unsupported roots", async () => {
  const { GET } = await import("@/app/api/media/[...key]/route")

  const rejectedPrivate = await GET(
    new Request("http://localhost:3000/api/media/users/u-1/private/secret.jpg"),
    { params: Promise.resolve({ key: ["users", "u-1", "private", "secret.jpg"] }) }
  )
  assert.equal(rejectedPrivate.status, 400)

  const rejectedRoot = await GET(
    new Request("http://localhost:3000/api/media/other/u-1/a.jpg"),
    { params: Promise.resolve({ key: ["other", "u-1", "a.jpg"] }) }
  )
  assert.equal(rejectedRoot.status, 400)

  const originalFetch = globalThis.fetch
  let fetchedUrl = ""
  globalThis.fetch = (async (input) => {
    fetchedUrl = String(input)
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { "content-type": "image/webp" },
    })
  }) as typeof fetch

  try {
    const res = await GET(
      new Request("http://localhost:3000/api/media/users/u-1/avatar.webp"),
      { params: Promise.resolve({ key: ["users", "u-1", "avatar.webp"] }) }
    )
    assert.equal(res.status, 200)
    assert.equal(res.headers.get("content-type"), "image/webp")
    assert.match(fetchedUrl, /\/media\/users\/u-1\/avatar\.webp$/)
  } finally {
    globalThis.fetch = originalFetch
  }
})
