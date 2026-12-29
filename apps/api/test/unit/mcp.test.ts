import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { describe, it } from "node:test"

import {
  MCP_TOOLS,
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  handleMcpJsonRpcRequest,
  hasMcpScopeForTool,
  isAllowedMcpCorsOrigin,
  isAllowedMcpRedirectUri,
  isGoogleManagedRedirectUri,
  isValidExternalMcpClientId,
  parseMcpScopes,
  resolveMcpOrigin,
  verifyPkceS256,
} from "../../src/modules/mcp/pure.js"

describe("mcp protocol and oauth pure helpers", () => {
  it("validates Gemini, localhost, custom CSV, and malicious redirect URIs", () => {
    assert.equal(
      isAllowedMcpRedirectUri(
        "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-108b6fe20c373d906d936a7f"
      ),
      true
    )
    assert.equal(
      isAllowedMcpRedirectUri(
        "https://vertexaisearch.cloud.google.com/oauth-redirect"
      ),
      true
    )
    assert.equal(
      isAllowedMcpRedirectUri("http://127.0.0.1:6274/oauth/callback"),
      true
    )
    assert.equal(
      isAllowedMcpRedirectUri(
        "https://custom.example.com/cb",
        "https://custom.example.com/cb"
      ),
      true
    )
    assert.equal(
      isAllowedMcpRedirectUri("https://evil.example.com/steal"),
      false
    )
    assert.equal(
      isAllowedMcpRedirectUri("http://api.example.com/oauth/callback"),
      false
    )
    assert.equal(
      isAllowedMcpRedirectUri(
        "https://oauth-redirect.googleusercontent.com/r/abc#frag"
      ),
      false
    )

    assert.equal(
      isGoogleManagedRedirectUri(
        "https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-108b6fe20c373d906d936a7f"
      ),
      true
    )
    assert.equal(
      isGoogleManagedRedirectUri("http://127.0.0.1:6274/oauth/callback"),
      false
    )
    assert.equal(
      isGoogleManagedRedirectUri("https://evil.example/r/x"),
      false
    )
    assert.equal(
      isValidExternalMcpClientId(
        "619069630775-rplrab3ntouth07qva1elr84ggqfjfn3.apps.googleusercontent.com"
      ),
      true
    )
    assert.equal(isValidExternalMcpClientId(""), false)
    assert.equal(isValidExternalMcpClientId("bad client id"), false)
    assert.equal(isValidExternalMcpClientId("bad\nclient"), false)
  })

  it("verifies PKCE S256 challenges strictly", () => {
    const verifier = "a_valid_pkce_code_verifier_string_with_sufficient_length_43"
    const challenge = createHash("sha256").update(verifier).digest("base64url")
    assert.equal(verifyPkceS256(verifier, challenge), true)
    assert.equal(verifyPkceS256(`${verifier}x`, challenge), false)
    assert.equal(verifyPkceS256("short", challenge), false)
  })

  it("builds RFC 9728, RFC 8414, CORS, and origin metadata safely", () => {
    assert.equal(
      resolveMcpOrigin({
        apiPublicUrl: "https://api.hangbong.com/",
        nodeEnv: "production",
        forwardedProto: "http",
        forwardedHost: "evil.example.com",
      }),
      "https://api.hangbong.com"
    )
    assert.equal(
      resolveMcpOrigin({
        apiPublicUrl: "http://localhost:4000",
        nodeEnv: "development",
        forwardedProto: "https",
        forwardedHost: "dev-tunnel.trycloudflare.com",
      }),
      "https://dev-tunnel.trycloudflare.com"
    )

    const prm = buildProtectedResourceMetadata("https://api.hangbong.com")
    assert.equal(prm.resource, "https://api.hangbong.com/mcp")
    assert.deepEqual(prm.authorization_servers, ["https://api.hangbong.com"])

    const asMeta = buildAuthorizationServerMetadata("https://api.hangbong.com")
    assert.equal(
      asMeta.authorization_endpoint,
      "https://api.hangbong.com/mcp/oauth/authorize"
    )
    assert.equal(
      asMeta.registration_endpoint,
      "https://api.hangbong.com/mcp/oauth/register"
    )

    assert.equal(
      isAllowedMcpCorsOrigin("https://gemini.google.com", "production", []),
      true
    )
    assert.equal(
      isAllowedMcpCorsOrigin(
        "https://abc.googleusercontent.com",
        "production",
        []
      ),
      true
    )
    assert.equal(
      isAllowedMcpCorsOrigin("https://evil.example.com", "production", []),
      false
    )
  })

  it("handles Streamable HTTP JSON-RPC lifecycle, tools/list, tools/call, and errors", async () => {
    const noop = async () => ({ ok: true })

    const init = await handleMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26" },
      },
      { executeTool: noop }
    )
    assert.equal(init.statusCode, 200)
    assert.equal(init.negotiatedProtocolVersion, "2025-03-26")

    const notif = await handleMcpJsonRpcRequest(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { executeTool: noop }
    )
    assert.equal(notif.statusCode, 202)
    assert.equal(notif.body, null)

    const ping = await handleMcpJsonRpcRequest(
      { jsonrpc: "2.0", id: 2, method: "ping" },
      { executeTool: noop }
    )
    assert.equal(ping.statusCode, 200)

    const list = await handleMcpJsonRpcRequest(
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      { executeTool: noop }
    )
    const listBody = list.body as { result: { tools: typeof MCP_TOOLS } }
    assert.equal(listBody.result.tools.length, MCP_TOOLS.length)

    const callOk = await handleMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "list_stores", arguments: {} },
      },
      { executeTool: async () => ({ stores: [{ id: "s1" }] }) }
    )
    const okBody = callOk.body as { result: { isError: boolean } }
    assert.equal(okBody.result.isError, false)

    const callErr = await handleMcpJsonRpcRequest(
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "list_stores", arguments: {} },
      },
      {
        executeTool: async () => {
          throw new Error("Store access denied")
        },
      }
    )
    const errBody = callErr.body as {
      result: { isError: boolean; content: Array<{ text: string }> }
    }
    assert.equal(errBody.result.isError, true)
    assert.equal(errBody.result.content[0]?.text, "Store access denied")

    const unknown = await handleMcpJsonRpcRequest(
      { jsonrpc: "2.0", id: 6, method: "resources/list" },
      { executeTool: noop }
    )
    const unknownBody = unknown.body as { error: { code: number } }
    assert.equal(unknownBody.error.code, -32601)
  })

  it("enforces MCP OAuth scope parsing and read/write tool boundaries", () => {
    assert.deepEqual(parseMcpScopes(undefined), ["mcp:read"])
    assert.deepEqual(parseMcpScopes("admin:all mcp:read"), ["mcp:read"])
    assert.deepEqual(parseMcpScopes("mcp:read mcp:write"), ["mcp:read", "mcp:write"])
    assert.equal(hasMcpScopeForTool(["mcp:read"], "list_orders"), true)
    assert.equal(hasMcpScopeForTool(["mcp:read"], "fulfill_order"), false)
    assert.equal(hasMcpScopeForTool(["mcp:read"], "adjust_stock"), false)
    assert.equal(hasMcpScopeForTool(["mcp:write"], "fulfill_order"), true)
    assert.equal(hasMcpScopeForTool(["mcp:write"], "adjust_stock"), true)
  })
})
