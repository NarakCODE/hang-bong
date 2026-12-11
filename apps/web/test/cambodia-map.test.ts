import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { AuthAside } from "@/components/auth/auth-aside"
import { AuthShell } from "@/components/auth/auth-shell"
import { CambodiaDotMap } from "@/components/brand/cambodia-dot-map"
import {
  CAMBODIA_BACKDROP_MAP,
  CAMBODIA_SHOWCASE_MAP,
  type CambodiaCityId,
} from "@/components/brand/cambodia-dot-map-data"
import { CambodiaCoverage } from "@/components/marketing/cambodia-coverage"

test("Cambodia map datasets keep cities in bounds and carve Tonle Sap interior", () => {
  const cityIds: CambodiaCityId[] = [
    "phnom-penh",
    "siem-reap",
    "battambang",
    "kampot",
    "sihanoukville",
  ]

  assert.ok(CAMBODIA_SHOWCASE_MAP.cambodia.length > 2000)
  assert.ok(CAMBODIA_BACKDROP_MAP.cambodia.length > 1000)

  for (const projection of [CAMBODIA_SHOWCASE_MAP, CAMBODIA_BACKDROP_MAP]) {
    assert.ok(projection.cambodia.length > 1000)
    assert.ok(projection.neighbors.length > 1000)
    assert.equal(projection.meridians.length, 4)

    for (const id of cityIds) {
      const point = projection.cities[id]
      assert.ok(point.x > 0 && point.x < projection.width)
      assert.ok(point.y > 0 && point.y < projection.height)
    }
  }

  // Continuous Tonle Sap lake channel (NW -> SE across rows 25..31) must remain carved out.
  for (const [col, row] of [
    [45, 25],
    [46, 27],
    [48, 29],
    [50, 31],
  ]) {
    const occupied = CAMBODIA_SHOWCASE_MAP.cambodia.some(
      ([dotCol, dotRow]) => dotCol === col && dotRow === row
    )
    assert.equal(occupied, false)
  }
})

test("CambodiaDotMap animates dots and targets multiple cities cleanly", () => {
  const cities: { id: CambodiaCityId; label: string }[] = [
    { id: "phnom-penh", label: "Phnom Penh" },
    { id: "siem-reap", label: "Siem Reap" },
    { id: "sihanoukville", label: "Sihanoukville" },
  ]

  const beaconCoords = new Set<string>()
  for (const { id, label } of cities) {
    const html = renderToStaticMarkup(
      createElement(CambodiaDotMap, {
        variant: "showcase",
        interactive: true,
        activeCityId: id,
      })
    )
    const pt = CAMBODIA_SHOWCASE_MAP.cities[id]
    const expectedTranslate = `translate3d(${pt.x}px, ${pt.y}px, 0)`
    assert.ok(html.includes(expectedTranslate))
    beaconCoords.add(expectedTranslate)

    assert.match(html, new RegExp(`aria-pressed="true" aria-label="Inspect ${label} hub`))
    assert.match(html, /cambodia-dot-pulse/)
    assert.match(html, /transform:scale\(/)
    assert.doesNotMatch(html, /<div[^>]*style="transform:/)
  }

  assert.equal(beaconCoords.size, 3)

  const backdropHtml = renderToStaticMarkup(
    createElement(CambodiaDotMap, {
      variant: "backdrop",
      activeCityId: "sihanoukville",
    })
  )
  assert.match(backdropHtml, /aria-hidden="true"/)
  assert.match(backdropHtml, /cambodia-dot-pulse/)
  assert.match(
    backdropHtml,
    new RegExp(
      `translate3d\\(${CAMBODIA_BACKDROP_MAP.cities.sihanoukville.x}px, ${CAMBODIA_BACKDROP_MAP.cities.sihanoukville.y}px, 0\\)`
    )
  )
  assert.doesNotMatch(backdropHtml, /<button/)
  assert.doesNotMatch(backdropHtml, /<div[^>]*style="transform:/)
})

test("CambodiaCoverage renders Cambodia map integration and AuthAside renders background panel", () => {
  const coverageHtml = renderToStaticMarkup(createElement(CambodiaCoverage))
  assert.match(coverageHtml, />Built for Cambodia commerce</)
  assert.match(coverageHtml, /Roast &amp; Co\. BKK1/)
  assert.match(coverageHtml, /Phnom Penh/)
  assert.match(coverageHtml, /Siem Reap/)
  assert.match(coverageHtml, /Battambang/)
  assert.match(coverageHtml, /Kampot/)
  assert.match(coverageHtml, /Sihanoukville/)

  const asideHtml = renderToStaticMarkup(
    createElement(AuthAside, { logoHref: "/login" })
  )
  assert.match(asideHtml, /aria-label="Workspace overview"/)
  assert.match(asideHtml, /aria-label="HangBong home"/)
  assert.match(asideHtml, /href="\/login"/)
  assert.match(asideHtml, /data-generation="current"/)
  assert.match(asideHtml, /M2 0H23Q25 0 25 2V37\.5H50/)
  assert.match(asideHtml, /translate\(45\.5, 62\) scale\(1\.32\)/)
  assert.doesNotMatch(asideHtml, /auth-marquee-mask/)
  assert.doesNotMatch(asideHtml, /auth-marquee-track/)
  assert.doesNotMatch(asideHtml, /New order #3531/)
  assert.doesNotMatch(asideHtml, /cambodia-dot-pulse/)
  assert.doesNotMatch(asideHtml, /stroke-dasharray="2 4"/)
  assert.doesNotMatch(asideHtml, /<img\b/)
  assert.match(asideHtml, /auth-aside-bg\.jpg/)
  assert.doesNotMatch(asideHtml, /bg-bg-black/)
  assert.doesNotMatch(asideHtml, /<aside[^>]*class="[^"]*\bdark\b/)
  assert.match(asideHtml, /Switch to dark mode/)

  const shellHtml = renderToStaticMarkup(
    createElement(AuthShell, {
      mainLabel: "Sign in",
      logoHref: "/login",
      children: createElement("div", null, "Form content"),
    })
  )
  assert.doesNotMatch(shellHtml, /class="dark min-h-screen/)
  assert.match(shellHtml, /lg:grid-cols-12/)
  assert.match(shellHtml, /lg:col-span-7/)
  assert.match(shellHtml, /xl:col-span-8/)
  assert.match(shellHtml, /lg:col-span-5/)
  assert.match(shellHtml, /xl:col-span-4/)
})
