import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { defaultPrintConfig } from "@hangbong/contracts"

import { PaperDocumentPreview } from "@/components/dashboard/printing-paper-preview"
import { PrintingCanvasStudio } from "@/components/dashboard/printing-canvas-studio"

const SAMPLE_STORE = {
  name: "Sokha Specialty Coffee",
  location: "Phnom Penh",
  supportHandle: "@sokha_coffee",
  currency: "USD" as const,
}

test("PrintingCanvasStudio and PaperDocumentPreview render all 3 artboards, privacy toggles, and KHR/bilingual copy", () => {
  const baseConfig = {
    ...defaultPrintConfig(),
    headerText: "Open daily 7AM – 9PM",
    locale: "both" as const,
  }

  const studioHtml = renderToStaticMarkup(
    React.createElement(PrintingCanvasStudio, {
      store: SAMPLE_STORE,
      config: baseConfig,
      deviceAutoPrint: true,
      canEdit: true,
      isDirty: true,
      saving: false,
      testingPrint: false,
      onConfigChange: () => {},
      onDeviceAutoPrintChange: () => {},
      onTestPrint: () => {},
      onSave: () => {},
      onReset: () => {},
    })
  )

  assert.match(studioHtml, /data-artboard="receipt"/)
  assert.match(studioHtml, /data-artboard="parcel_label"/)
  assert.match(studioHtml, /data-artboard="invoice"/)
  assert.match(studioHtml, /Open daily 7AM – 9PM/)
  assert.match(studioHtml, /Save changes/)
  assert.match(studioHtml, />Reset</)
  assert.match(studioHtml, /role="group" aria-label="Canvas controls"/)
  assert.match(studioHtml, /Sokha Specialty Coffee/)

  const giftStickerHtml = renderToStaticMarkup(
    React.createElement(PaperDocumentPreview, {
      config: { ...baseConfig, hidePricesOnParcelLabel: true },
      store: { ...SAMPLE_STORE, currency: "KHR" },
      docType: "parcel_label",
      paperSize: "100x150",
      scenario: "cod_rider",
    })
  )
  assert.match(giftStickerHtml, /Prices hidden/)
  assert.match(giftStickerHtml, /QR hidden \(gift privacy\)/)
  assert.match(giftStickerHtml, /74,000/)

  const fourUpHtml = renderToStaticMarkup(
    React.createElement(PaperDocumentPreview, {
      config: baseConfig,
      store: SAMPLE_STORE,
      docType: "parcel_label",
      paperSize: "a4_4up",
    })
  )
  assert.match(fourUpHtml, /4 stickers per page/)
})
