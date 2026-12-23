import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { BarcodeScannerDialogBody } from "@/components/pos/barcode-scanner-dialog"

test("BarcodeScannerDialog names its close button and keeps Apply enabled for hardware scanners", () => {
  const html = renderToStaticMarkup(
    React.createElement(BarcodeScannerDialogBody, {
      open: true,
      onOpenChange: () => {},
      onDetected: () => {},
    })
  )

  assert.match(html, /aria-label="Close barcode scanner"/)
  assert.match(html, /<label[^>]*>(?:<span[^>]*>)?Barcode(?:<\/span>)?.*?<\/label>/)
  assert.match(html, /<button[^>]*type="submit"[^>]*>.*?Apply barcode(?:<\/span>)?<\/button>/)
  assert.doesNotMatch(html, /type="submit"[^>]*\sdisabled(?==|>|\s)/)
  assert.doesNotMatch(html, /<video/)
})
