import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { StorefrontHeader } from "@/components/storefront/storefront-header"
import type { PublicStorefrontData } from "@/lib/api/storefront"

function renderHeader(logoUrl: string | null): string {
  const store = {
    name: "Roast & Co. Coffee",
    slug: "roastco",
    logoUrl,
    uiConfig: {
      displayName: "Roast & Co. Coffee",
      tagline: "",
      announcement: "",
      showAnnouncement: false,
      coverImageUrl: null,
    },
  } as unknown as PublicStorefrontData["store"]
  return renderToStaticMarkup(
    React.createElement(StorefrontHeader, {
      store,
      startBotUrl: null,
      initData: "",
      categories: [],
      activeCategory: "all",
      onCategoryChange: () => {},
      search: "",
      onSearchChange: () => {},
    })
  )
}

test("a shop without a logo shows the shop icon, not a generated picture", () => {
  const html = renderHeader(null)
  assert.doesNotMatch(html, /<img/)
  assert.doesNotMatch(html, /dicebear/)
  assert.match(
    html,
    /role="img" aria-label="Roast &amp; Co\. Coffee"[^>]*><svg/
  )
})

test("a shop with a logo shows it through the media proxy", () => {
  const html = renderHeader("https://api.example.com/media/stores/s-1/logo.jpg")
  assert.match(html, /<img src="\/api\/media\/stores\/s-1\/logo\.jpg"/)
})
