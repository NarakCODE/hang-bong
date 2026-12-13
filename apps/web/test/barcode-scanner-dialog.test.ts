import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { BarcodeScannerDialog } from "@/components/pos/barcode-scanner-dialog"

test("BarcodeScannerDialog renders structured dialog with drawer overlay layering and submit-enabled Apply button", () => {
  const html = renderToStaticMarkup(
    React.createElement(BarcodeScannerDialog, {
      open: true,
      disablePortal: true,
      overlayZIndex: "drawer",
      onOpenChange: () => {},
      onDetected: () => {},
    })
  )

  assert.match(html, /role="dialog"/)
  assert.match(html, /data-variant="structured"/)
  assert.match(html, /z-\[60\]/)
  assert.match(html, /aria-label="Close barcode scanner"/)
  assert.match(html, /<label[^>]*>(?:<span[^>]*>)?Barcode(?:<\/span>)?<\/label>/)
  assert.match(html, /<button[^>]*type="submit"[^>]*>.*?Apply barcode(?:<\/span>)?<\/button>/)
  assert.doesNotMatch(html, /type="submit"[^>]*\sdisabled(?==|>|\s)/)
  assert.doesNotMatch(html, /<video/)
})
