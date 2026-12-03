import assert from "node:assert/strict"
import test from "node:test"

import {
  isLightboxOutsideDismissTarget,
  resolveNaturalImageDimensions,
} from "@/lib/lightbox-sizing"

test("resolveNaturalImageDimensions validates positive finite dimensions", () => {
  assert.deepEqual(resolveNaturalImageDimensions(1920, 1080), {
    width: 1920,
    height: 1080,
  })
  assert.deepEqual(resolveNaturalImageDimensions(800.4, 1200.6), {
    width: 800,
    height: 1201,
  })
  assert.equal(resolveNaturalImageDimensions(0, 900), null)
  assert.equal(resolveNaturalImageDimensions(1200, 0), null)
  assert.equal(resolveNaturalImageDimensions(-100, 200), null)
  assert.equal(resolveNaturalImageDimensions(undefined, 900), null)
  assert.equal(resolveNaturalImageDimensions(Number.NaN, 900), null)
})

test("isLightboxOutsideDismissTarget allows empty backdrop/slide clicks and blocks media/chrome clicks", () => {
  const makeTarget = (matchedSelector: string | null) =>
    ({
      closest: (selector: string) =>
        matchedSelector && selector.includes(matchedSelector) ? {} : null,
    }) as unknown as EventTarget

  assert.equal(isLightboxOutsideDismissTarget(makeTarget(null)), true)
  assert.equal(
    isLightboxOutsideDismissTarget(makeTarget('[data-slot="lightbox-media"]')),
    false
  )
  assert.equal(
    isLightboxOutsideDismissTarget(makeTarget('[data-slot="lightbox-header"]')),
    false
  )
  assert.equal(
    isLightboxOutsideDismissTarget(makeTarget('[data-slot="lightbox-footer"]')),
    false
  )
  assert.equal(isLightboxOutsideDismissTarget(makeTarget("button")), false)
  assert.equal(isLightboxOutsideDismissTarget(null), false)
})
