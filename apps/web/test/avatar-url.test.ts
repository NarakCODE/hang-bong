import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { Avatar } from "@workspace/ui/components/ui/avatar"

import { safeCustomerAvatar } from "@/components/inbox/inbox-utils"
import { getUserAvatarUrl, resolveUserAvatarUrl } from "@/lib/hangbong-types"

test("user and customer avatar helpers use dicebear 11.x jonna seeded URLs with safe media precedence", () => {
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
