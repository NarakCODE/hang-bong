import assert from "node:assert/strict"
import test from "node:test"

import { installBackGuard, registerBackGuard } from "@/lib/back-guard"

test("the back guard stops later popstate listeners only while it is registered", () => {
  const target = new EventTarget()
  let routed = 0
  installBackGuard(target)
  target.addEventListener("popstate", () => {
    routed += 1
  })
  const goBack = () => target.dispatchEvent(new Event("popstate"))

  goBack()
  assert.equal(routed, 1)

  let stays = true
  const unregister = registerBackGuard(() => stays)
  goBack()
  assert.equal(routed, 1)
  stays = false
  goBack()
  assert.equal(routed, 2)

  stays = true
  unregister()
  goBack()
  assert.equal(routed, 3)
})
