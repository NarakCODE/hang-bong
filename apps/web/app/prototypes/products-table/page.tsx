import * as React from "react"
import type { Metadata } from "next"

import { ProductsTableHarness } from "./harness"

export const metadata: Metadata = {
  title: "Product table variants prototype",
  description:
    "Product-centric expandable parent-child table variants built with /prototype, /animate, and /break-ui.",
}

export default function ProductsTablePrototypePage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-bg-base" />}>
      <ProductsTableHarness />
    </React.Suspense>
  )
}
