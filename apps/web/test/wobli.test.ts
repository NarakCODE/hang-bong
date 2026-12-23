import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { brand } from "wobli"
import emptyInbox from "wobli/icons/empty-inbox"

import { WobliSticker } from "@/components/brand/wobli-sticker"

test("WobliSticker renders a labelled canvas on the server", () => {
  const palette = brand("#2563ff", "#1851e0")
  assert.equal(palette.main, "#2563ff")
  assert.equal(palette.deep, "#1851e0")

  const html = renderToStaticMarkup(
    React.createElement(WobliSticker, { icon: emptyInbox, label: "Empty inbox" })
  )
  assert.match(html, /role="img"/)
  assert.match(html, /aria-label="Empty inbox"/)
  assert.match(html, /aspect-square/)
})
