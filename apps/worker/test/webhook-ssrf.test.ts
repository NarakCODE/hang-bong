import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { validateWebhookTargetUrl } from "../src/webhook-ssrf-pure.js"

describe("outbound webhook SSRF validation", () => {
  it("blocks cloud metadata, IPv6 loopback, private/CGNAT IPs, and private DNS records in production", async () => {
    const publicDns = async () => [{ address: "93.184.216.34" }]
    const privateDns = async () => [{ address: "10.0.0.15" }]
    const metadataDns = async () => [{ address: "169.254.169.254" }]

    assert.ok(
      await validateWebhookTargetUrl("https://[::1]/hook", {
        appEnv: "production",
        lookupAll: publicDns,
      })
    )
    assert.ok(
      await validateWebhookTargetUrl("https://127.0.0.2/hook", {
        appEnv: "production",
        lookupAll: publicDns,
      })
    )
    assert.ok(
      await validateWebhookTargetUrl("https://100.64.0.1/hook", {
        appEnv: "production",
        lookupAll: publicDns,
      })
    )
    assert.ok(
      await validateWebhookTargetUrl("https://rebind.example.com/hook", {
        appEnv: "production",
        lookupAll: privateDns,
      })
    )
    assert.ok(
      await validateWebhookTargetUrl("http://meta.example.com/hook", {
        appEnv: "development",
        lookupAll: metadataDns,
      })
    )
    assert.equal(
      await validateWebhookTargetUrl("https://hooks.example.com/order", {
        appEnv: "production",
        lookupAll: publicDns,
      }),
      null
    )
  })
})
