import assert from "node:assert/strict"
import test from "node:test"

import { customerLabelColorSchema } from "@hangbong/contracts"
import { hexToHsv, hsvToHex, normalizeHex } from "@workspace/ui/lib/color"

test("normalizeHex accepts short and unprefixed forms and rejects the rest", () => {
  assert.equal(normalizeHex(" #EB5757 "), "#eb5757")
  assert.equal(normalizeHex("eb5757"), "#eb5757")
  assert.equal(normalizeHex("#f0a"), "#ff00aa")
  for (const bad of ["", "#", "#12", "#12345", "#1234567", "##12345", "red"]) {
    assert.equal(normalizeHex(bad), null, bad)
  }
})

test("hex survives a round trip through HSV", () => {
  for (let n = 0; n <= 0xffffff; n += 4099) {
    const hex = `#${n.toString(16).padStart(6, "0")}` as const
    assert.equal(hsvToHex(hexToHsv(hex)), hex)
  }
  assert.equal(hsvToHex({ h: 360, s: 1, v: 1 }), "#ff0000")
  assert.equal(Math.round(hexToHsv("#2563ff").h), 223)
})

test("label colors accept presets and lowercase hex only", () => {
  for (const good of ["blue", "purple", "#eb5757"]) {
    assert.equal(customerLabelColorSchema.safeParse(good).success, true, good)
  }
  for (const bad of ["pink", "#EB5757", "#fff", "#eb5757;", "red;x", ""]) {
    assert.equal(customerLabelColorSchema.safeParse(bad).success, false, bad)
  }
})
