import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { AdjustStockDialog } from "@/components/dashboard/adjust-stock-dialog"
import { CategoryCombobox } from "@/components/dashboard/category-combobox"
import { BarcodeScannerDialog } from "@/components/pos/barcode-scanner-dialog"
import { formatStoreMinor } from "@/lib/hangbong-types"

const testDir = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(testDir, "../../..")

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(repoRoot, relPath), "utf8")
}

test("ProductFormPage viewport overflow and Zod limit contracts hold across 320px–1920px", () => {
  const src = readRepoFile("apps/web/components/dashboard/product-form-page.tsx")

  // Telegram deep link input + Copy button cannot push horizontally past 320px or 200% zoom
  assert.match(src, /className="flex min-w-0 items-center gap-2"/)
  assert.match(src, /inputClassName="font-mono text-body-mini-regular"/)

  // Variant fields stay 2-col at 1024px and only go 3-col at @2xl so Barcode stays wide
  assert.match(src, /@sm:grid-cols-2 @2xl:grid-cols-3/)
  assert.doesNotMatch(src, /@sm:grid-cols-2 @lg:grid-cols-3/)

  // Variant header stacks below @sm so 320px titles and badges never squeeze
  assert.match(src, /flex-col gap-2\.5 @sm:flex-row @sm:items-start @sm:justify-between/)

  // Sticky sidebar scrolls vertically without spawning an internal horizontal scrollbar
  assert.match(src, /lg:max-h-\[calc\(100dvh-6rem\)\] lg:overflow-x-hidden lg:overflow-y-auto/)

  // Summary rows wrap cleanly and never multiply KHR minor units by 40
  assert.match(src, /formatStoreMinor\(/)
  assert.equal(formatStoreMinor(14_000, "KHR"), "14,000\u2009៛")
  assert.equal(formatStoreMinor(99_999_999_900, "KHR"), "99,999,999,900\u2009៛")
  assert.equal(formatStoreMinor(9_999_999_999, "USD"), "$99,999,999.99")

  // Create mode slices imageLabel to Zod max(80) and enforces maxLength/max caps
  assert.match(src, /imageLabel:\s*trimmedName\.slice\(0,\s*MAX_IMAGE_LABEL\)/)
  assert.match(src, /maxLength=\{MAX_PRODUCT_NAME\}/)
  assert.match(src, /maxLength=\{MAX_DESCRIPTION\}/)
  assert.match(src, /maxLength=\{MAX_SKU\}/)
  assert.match(src, /maxLength=\{MAX_BARCODE\}/)
  assert.match(src, /maxLength=\{MAX_LIVE_CODE\}/)
})

test("CategoryCombobox & Combobox.Content clamp popover width and landscape height", () => {
  const comboboxPrimitive = readRepoFile("packages/ui/src/components/ui/combobox.tsx")
  const categorySrc = readRepoFile("apps/web/components/dashboard/category-combobox.tsx")

  // fullWidth locks popover width to trigger width (not unbounded min-w) and caps viewport bounds
  assert.match(comboboxPrimitive, /fullWidth && 'w-\(--radix-popover-trigger-width\)'/)
  assert.match(comboboxPrimitive, /max-w-\[calc\(100vw-1rem\)\]/)
  assert.match(comboboxPrimitive, /--radix-popover-content-available-height/)

  // Inline New category form scrolls internally in 844x390 landscape and wraps footer buttons
  assert.match(categorySrc, /min-h-0 flex-1 flex-col gap-3 overflow-y-auto/)
  assert.match(categorySrc, /flex-wrap items-center justify-end/)

  const html = renderToStaticMarkup(
    React.createElement(CategoryCombobox, {
      id: "product-form-category",
      categories: [
        {
          id: "cat-1",
          name: "Benachrichtigungseinstellungen-Enterprise-Merchandise-Wholesale-Supply-Pack",
          nameKm: "កាហ្វេអារ៉ាប៊ីកាពិសេសប្រចាំតំបន់ខ្ពង់រាបមណ្ឌលគិរី",
          active: true,
          order: 0,
        },
      ],
      value: "cat-1",
      onValueChange: () => {},
    })
  )
  assert.match(html, /truncate/)
})

test("ImageCropperDialog, BarcodeScannerDialog, and AdjustStockDialog hold at 320px and 844x390 landscape", () => {
  const cropperSrc = readRepoFile("apps/web/components/ui/image-cropper-dialog.tsx")
  assert.match(cropperSrc, /h-80 max-h-\[42dvh\] min-h-36/)
  assert.match(cropperSrc, /min-w-44 flex-1/)
  assert.match(cropperSrc, /flex-row flex-wrap items-center justify-between/)
  assert.match(cropperSrc, /whitespace-nowrap font-mono/)

  const barcodeSrc = readRepoFile("apps/web/components/pos/barcode-scanner-dialog.tsx")
  assert.match(barcodeSrc, /aspect-video max-h-\[36dvh\] w-full max-w-full object-cover/)
  assert.match(barcodeSrc, /DialogBody scrollShadow/)
  assert.match(barcodeSrc, /maxLength=\{64\}/)

  const barcodeHtml = renderToStaticMarkup(
    React.createElement(BarcodeScannerDialog, {
      open: true,
      disablePortal: true,
      onOpenChange: () => {},
      onDetected: () => {},
    })
  )
  assert.match(barcodeHtml, /flex-wrap gap-2/)

  const adjustSrc = readRepoFile("apps/web/components/dashboard/adjust-stock-dialog.tsx")
  assert.match(adjustSrc, /line-clamp-2 min-w-0 wrap-anywhere/)
  assert.match(adjustSrc, /DialogBody scrollShadow/)
  assert.match(adjustSrc, /DialogFooter divider className="flex-wrap"/)

  const adjustHtml = renderToStaticMarkup(
    React.createElement(AdjustStockDialog, {
      disablePortal: true,
      target: {
        product: {
          id: "p1",
          name: "MondulkiriSingleOriginReserveBatch2026LimitedEditionWholesaleExportGrade",
          nameKm: "កាហ្វេពិសេស",
          categoryId: "",
          description: "",
          active: true,
          imageLabel: "MO",
          variants: [],
        },
        variant: {
          id: "v1",
          title: "Wholesale-Box-25kg-Edition",
          sku: "HB-CAMBODIA-MONDULKIRI-ARABICA-DARKROAST-2026-LIMITED-BATCH-0001",
          priceMinor: 99_999_999_900,
          onHand: 1_000_000,
          reserved: 999_999,
          lowStockThreshold: 1_000_000,
        },
      },
      onClose: () => {},
      onConfirm: async () => true,
    })
  )
  assert.match(adjustHtml, /line-clamp-2/)
  assert.match(adjustHtml, /1,000,000/)
  assert.match(adjustHtml, /999,999/)
  assert.match(adjustHtml, /flex-wrap/)
})
