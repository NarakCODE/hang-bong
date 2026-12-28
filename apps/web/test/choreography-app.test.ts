import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { NextIntlClientProvider } from "next-intl"
import { renderToStaticMarkup } from "react-dom/server"

import RootLoading from "@/app/loading"
import { AuthShell } from "@/components/auth/auth-shell"
import { CartProductSections } from "@/components/storefront/cart-product-sections"
import { StepSwap } from "@/components/ui/step-swap"
import type { ProductRecord } from "@/lib/api/schemas"

test("StepSwap omits entrance class on initial render by default and applies directional classes when enabled", () => {
  const initialHtml = renderToStaticMarkup(
    React.createElement(StepSwap, {
      activeKey: "store",
      direction: 1,
      variant: "step",
      children: React.createElement("p", null, "Step 1"),
    })
  )
  assert.doesNotMatch(initialHtml, /step-enter-forward/)
  assert.doesNotMatch(initialHtml, /view-enter/)

  const forwardHtml = renderToStaticMarkup(
    React.createElement(StepSwap, {
      activeKey: "business_type",
      direction: 1,
      variant: "step",
      animateInitial: true,
      children: React.createElement("p", null, "Step 2"),
    })
  )
  assert.match(forwardHtml, /step-enter-forward/)

  const backwardHtml = renderToStaticMarkup(
    React.createElement(StepSwap, {
      activeKey: "store",
      direction: -1,
      variant: "step",
      animateInitial: true,
      children: React.createElement("p", null, "Step 1"),
    })
  )
  assert.match(backwardHtml, /step-enter-backward/)
})

test("RootLoading uses --delay animation variable instead of transition delay-150", () => {
  const html = renderToStaticMarkup(
    React.createElement(NextIntlClientProvider, {
      locale: "en",
      messages: {},
      children: React.createElement(RootLoading),
    })
  )
  assert.match(html, /page-fade-in/)
  assert.match(html, /--delay:150ms/)
  assert.doesNotMatch(html, /delay-150/)
  assert.doesNotMatch(html, /animate-pulse/)
})

test("AuthShell separates decoration fade-in from lead form entrance", () => {
  const html = renderToStaticMarkup(
    React.createElement(AuthShell, {
      mainLabel: "Sign in",
      headline: "Test headline",
      children: React.createElement("div", null, "Form content"),
    })
  )
  assert.match(html, /page-fade-in[^>]*>Test headline/)
  assert.match(html, /page-enter/)
})

test("CartProductSections renders collapsing grid wrappers around items and groups", () => {
  const products = [
    {
      id: "prod-1",
      storeId: "store-1",
      categoryId: null,
      name: "Iced Latte",
      nameKm: "កាហ្វេទឹកដោះគោ",
      description: "",
      imageUrl: null,
      galleryUrls: [],
      status: "active",
      variants: [
        {
          id: "var-1",
          productId: "prod-1",
          title: "Regular",
          sku: "LAT-R",
          liveCode: "A1",
          priceMinor: 350,
          availableQty: 5,
          stockQty: 5,
          reservedQty: 0,
        },
      ],
    },
  ] as unknown as ProductRecord[]

  const html = renderToStaticMarkup(
    React.createElement(CartProductSections, {
      items: [
        {
          productId: "prod-1",
          productName: "Iced Latte",
          variantId: "var-1",
          variantTitle: "Regular",
          priceMinor: 350,
          availableQty: 5,
          imageUrl: null,
          qty: 2,
          lineTotalMinor: 700,
        },
      ],
      products,
      currency: "USD",
      onUpdateCart: () => {},
      onSwitchVariant: () => {},
    })
  )

  assert.match(html, /transition-\[grid-template-rows,opacity,padding\]/)
  assert.match(html, /grid-rows-\[1fr\]/)
  assert.match(html, /pb-0/)
  assert.match(html, /Iced Latte/)
  assert.match(html, /\$7\.00/)
})
