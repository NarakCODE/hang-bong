import { createHash, timingSafeEqual } from "node:crypto"

export const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const

export const LATEST_MCP_PROTOCOL_VERSION = SUPPORTED_MCP_PROTOCOL_VERSIONS[0]

const GOOGLE_REDIRECT_PATHS_BY_HOST: Readonly<
  Record<string, ReadonlyArray<string>>
> = {
  "oauth-redirect.googleusercontent.com": ["/r/", "/a/"],
  "oauth-redirect-sandbox.googleusercontent.com": ["/r/", "/a/"],
  "oauth-redirect-test.googleusercontent.com": ["/r/", "/a/"],
  "vertexaisearch.cloud.google.com": ["/oauth-redirect"],
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"])

export interface McpToolDefinition {
  name: string
  description: string
  inputSchema: {
    type: "object"
    properties: Record<string, unknown>
    required?: string[]
    additionalProperties?: boolean
  }
  annotations: {
    readOnlyHint: boolean
    destructiveHint: boolean
    idempotentHint: boolean
  }
}

export const MCP_TOOLS: ReadonlyArray<McpToolDefinition> = [
  {
    name: "list_stores",
    description:
      "List HangBong merchant stores the authenticated user belongs to, along with their IDs, slugs, currencies, statuses, and user roles.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "get_store_analytics",
    description:
      "Get paid revenue, paid order count, total order count, awaiting verification count, and conversion rate for a store.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        range: {
          type: "string",
          enum: ["today", "7d", "30d"],
          default: "today",
        },
      },
      required: ["storeId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "list_orders",
    description:
      "List orders in a store with optional status filter and cursor pagination.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        status: {
          type: "string",
          enum: [
            "pending_payment",
            "awaiting_verification",
            "partially_paid",
            "paid",
            "preparing",
            "shipped",
            "completed",
            "rejected",
            "expired",
            "cancelled",
            "refunded",
            "partially_refunded",
          ],
        },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
        cursor: { type: "string" },
      },
      required: ["storeId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "get_order",
    description:
      "Get full order details including items, customer contact, payment status, KHQR/slip state, and print tracking for an order.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        orderId: { type: "string", format: "uuid", description: "Order UUID" },
      },
      required: ["storeId", "orderId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "list_products",
    description:
      "List catalog products and variants for a store with optional search query and publish filter.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        q: { type: "string", maxLength: 100 },
        status: {
          type: "string",
          enum: ["all", "published", "draft"],
          default: "all",
        },
        page: { type: "integer", minimum: 1 },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
      },
      required: ["storeId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "list_customers",
    description:
      "List customers in a store with optional search query and archive status filter.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        q: { type: "string", maxLength: 100 },
        status: {
          type: "string",
          enum: ["active", "archived", "all"],
          default: "active",
        },
        page: { type: "integer", minimum: 1 },
        limit: { type: "integer", minimum: 1, maximum: 50, default: 20 },
      },
      required: ["storeId"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
    },
  },
  {
    name: "fulfill_order",
    description:
      "Advance a paid order to preparing, shipped, or completed with optional tracking number and tracking URL.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        orderId: { type: "string", format: "uuid", description: "Order UUID" },
        status: {
          type: "string",
          enum: ["preparing", "shipped", "completed"],
        },
        deliveryProviderId: { type: "string", format: "uuid" },
        trackingNumber: { type: "string", maxLength: 120 },
        trackingUrl: { type: "string", format: "uri", maxLength: 500 },
      },
      required: ["storeId", "orderId", "status"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
  {
    name: "adjust_stock",
    description:
      "Adjust available stock quantity for a product variant by a positive or negative integer delta.",
    inputSchema: {
      type: "object",
      properties: {
        storeId: { type: "string", format: "uuid", description: "Store UUID" },
        variantId: {
          type: "string",
          format: "uuid",
          description: "Product variant UUID",
        },
        delta: {
          type: "integer",
          minimum: -10000,
          maximum: 10000,
          description: "Non-zero integer adjustment",
        },
        reason: {
          type: "string",
          enum: [
            "restock",
            "damaged",
            "recount",
            "return",
            "order_deduction",
            "correction",
          ],
        },
        note: { type: "string", maxLength: 500 },
      },
      required: ["storeId", "variantId", "delta", "reason"],
      additionalProperties: false,
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    },
  },
]

function firstHeaderValue(value: string | string[] | undefined): string {
  if (!value) return ""
  const raw = Array.isArray(value) ? (value[0] ?? "") : value
  return raw.split(",")[0]?.trim() ?? ""
}

export function resolveMcpOrigin(input: {
  apiPublicUrl: string
  nodeEnv: string
  forwardedProto?: string | string[]
  forwardedHost?: string | string[]
  host?: string | string[]
}): string {
  const configured = input.apiPublicUrl.replace(/\/+$/, "")
  if (input.nodeEnv === "production") {
    return configured
  }
  let parsedConfigured: URL
  try {
    parsedConfigured = new URL(configured)
  } catch {
    return configured
  }
  if (!LOOPBACK_HOSTS.has(parsedConfigured.hostname.toLowerCase())) {
    return configured
  }
  const fHost = firstHeaderValue(input.forwardedHost) || firstHeaderValue(input.host)
  const fProto = firstHeaderValue(input.forwardedProto) || parsedConfigured.protocol.replace(":", "")
  if (!fHost || !/^[a-z0-9.-]+(?::\d{1,5})?$/i.test(fHost)) {
    return configured
  }
  if (fProto !== "http" && fProto !== "https") {
    return configured
  }
  return `${fProto}://${fHost}`
}

export function buildProtectedResourceMetadata(origin: string) {
  const base = origin.replace(/\/+$/, "")
  return {
    resource: `${base}/mcp`,
    authorization_servers: [base],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp:read", "mcp:write"],
  }
}

export function buildAuthorizationServerMetadata(origin: string) {
  const base = origin.replace(/\/+$/, "")
  return {
    issuer: base,
    authorization_endpoint: `${base}/mcp/oauth/authorize`,
    token_endpoint: `${base}/mcp/oauth/token`,
    registration_endpoint: `${base}/mcp/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: [
      "none",
      "client_secret_post",
      "client_secret_basic",
    ],
    scopes_supported: ["mcp:read", "mcp:write"],
    service_documentation: `${base}/mcp`,
  }
}

export function isGoogleManagedRedirectUri(uri: string): boolean {
  if (!uri || uri.length > 2048) return false
  let parsed: URL
  try {
    parsed = new URL(uri)
  } catch {
    return false
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.hash ||
    parsed.username ||
    parsed.password
  ) {
    return false
  }
  const host = parsed.hostname.toLowerCase()
  const allowedPrefixes = GOOGLE_REDIRECT_PATHS_BY_HOST[host]
  if (!allowedPrefixes) return false
  return allowedPrefixes.some((prefix) =>
    prefix.endsWith("/")
      ? parsed.pathname.startsWith(prefix)
      : parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)
  )
}

export function isValidExternalMcpClientId(clientId: string): boolean {
  return /^[A-Za-z0-9._:@-]{4,256}$/.test(clientId)
}

export function isAllowedMcpRedirectUri(
  uri: string,
  extraAllowedCsv?: string
): boolean {
  if (!uri || uri.length > 2048) return false
  let parsed: URL
  try {
    parsed = new URL(uri)
  } catch {
    return false
  }
  if (parsed.hash || parsed.username || parsed.password) {
    return false
  }
  const host = parsed.hostname.toLowerCase()
  const isLoopback = LOOPBACK_HOSTS.has(host)

  if (parsed.protocol === "http:") {
    return isLoopback
  }
  if (parsed.protocol !== "https:") {
    return false
  }
  if (isLoopback) {
    return true
  }

  if (extraAllowedCsv) {
    const extras = extraAllowedCsv
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
    if (extras.includes(uri)) {
      return true
    }
  }

  if (host === "gemini.google.com") {
    return true
  }

  const allowedPrefixes = GOOGLE_REDIRECT_PATHS_BY_HOST[host]
  if (allowedPrefixes) {
    return allowedPrefixes.some((prefix) =>
      prefix.endsWith("/")
        ? parsed.pathname.startsWith(prefix)
        : parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)
    )
  }

  return false
}

export function verifyPkceS256(
  codeVerifier: string,
  codeChallenge: string
): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) {
    return false
  }
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
    return false
  }
  const expected = createHash("sha256").update(codeVerifier).digest("base64url")
  const left = Buffer.from(expected)
  const right = Buffer.from(codeChallenge)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function isAllowedMcpCorsOrigin(
  origin: string | undefined,
  nodeEnv: string,
  allowedAppOrigins: readonly string[]
): boolean {
  if (!origin) return false
  if (allowedAppOrigins.includes(origin)) return true
  let parsed: URL
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  const host = parsed.hostname.toLowerCase()
  if (parsed.protocol === "https:") {
    return (
      host === "gemini.google.com" || host.endsWith(".googleusercontent.com")
    )
  }
  if (nodeEnv !== "production" && parsed.protocol === "http:") {
    return LOOPBACK_HOSTS.has(host)
  }
  return false
}

const ALLOWED_MCP_SCOPES = new Set(["mcp:read", "mcp:write"])
const MCP_WRITE_TOOLS = new Set(["fulfill_order", "adjust_stock"])

export function parseMcpScopes(raw: string | undefined): string[] {
  if (!raw) return ["mcp:read"]
  const scopes = raw
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => ALLOWED_MCP_SCOPES.has(s))
  return scopes.length > 0 ? [...new Set(scopes)] : ["mcp:read"]
}

export function hasMcpScopeForTool(
  scopes: readonly string[],
  toolName: string
): boolean {
  if (MCP_WRITE_TOOLS.has(toolName)) {
    return scopes.includes("mcp:write")
  }
  return scopes.includes("mcp:read") || scopes.includes("mcp:write")
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function negotiateProtocolVersion(requested: unknown): string {
  if (typeof requested === "string") {
    const matched = SUPPORTED_MCP_PROTOCOL_VERSIONS.find(
      (version) => version === requested
    )
    if (matched) return matched
  }
  return LATEST_MCP_PROTOCOL_VERSION
}

type JsonRpcId = string | number | null

interface JsonRpcRequest {
  jsonrpc: "2.0"
  id?: JsonRpcId
  method: string
  params?: Record<string, unknown>
}

interface JsonRpcResponse {
  jsonrpc: "2.0"
  id: JsonRpcId
  result?: unknown
  error?: { code: number; message: string; data?: unknown }
}

function jsonRpcError(
  id: JsonRpcId,
  code: number,
  message: string
): JsonRpcResponse {
  return { jsonrpc: "2.0", id, error: { code, message } }
}

async function processSingleJsonRpcMessage(
  raw: unknown,
  deps: {
    executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>
  }
): Promise<{
  response: JsonRpcResponse | null
  negotiatedProtocolVersion?: string
}> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { response: jsonRpcError(null, -32600, "Invalid Request") }
  }
  const msg = raw as Partial<JsonRpcRequest>
  const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined
  const id: JsonRpcId =
    typeof msg.id === "string" || typeof msg.id === "number" || msg.id === null
      ? msg.id
      : null

  if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return { response: jsonRpcError(hasId ? id : null, -32600, "Invalid Request") }
  }

  // Notifications carry no `id` and expect no JSON-RPC response body.
  if (!hasId) {
    return { response: null }
  }

  const params =
    msg.params && typeof msg.params === "object" && !Array.isArray(msg.params)
      ? msg.params
      : {}

  switch (msg.method) {
    case "initialize": {
      const protocolVersion = negotiateProtocolVersion(params.protocolVersion)
      return {
        negotiatedProtocolVersion: protocolVersion,
        response: {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: {
              tools: { listChanged: false },
            },
            serverInfo: {
              name: "hangbong-mcp",
              version: "1.0.0",
            },
            instructions:
              "HangBong commerce MCP server. Call list_stores first to resolve the target storeId before calling store-scoped tools.",
          },
        },
      }
    }
    case "ping": {
      return {
        response: {
          jsonrpc: "2.0",
          id,
          result: {},
        },
      }
    }
    case "tools/list": {
      return {
        response: {
          jsonrpc: "2.0",
          id,
          result: {
            tools: MCP_TOOLS,
          },
        },
      }
    }
    case "tools/call": {
      const toolName = params.name
      if (typeof toolName !== "string" || toolName.length === 0) {
        return {
          response: jsonRpcError(id, -32602, "Invalid params: tool name required"),
        }
      }
      const toolExists = MCP_TOOLS.some((t) => t.name === toolName)
      if (!toolExists) {
        return {
          response: jsonRpcError(id, -32602, `Unknown tool: ${toolName}`),
        }
      }
      const toolArgs =
        params.arguments &&
        typeof params.arguments === "object" &&
        !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {}
      try {
        const result = await deps.executeTool(toolName, toolArgs)
        return {
          response: {
            jsonrpc: "2.0",
            id,
            result: {
              content: [
                {
                  type: "text",
                  text: JSON.stringify(result, null, 2),
                },
              ],
              structuredContent:
                result && typeof result === "object" && !Array.isArray(result)
                  ? result
                  : { value: result },
              isError: false,
            },
          },
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Tool execution failed"
        return {
          response: {
            jsonrpc: "2.0",
            id,
            result: {
              content: [{ type: "text", text: message }],
              isError: true,
            },
          },
        }
      }
    }
    default: {
      return {
        response: jsonRpcError(id, -32601, `Method not found: ${msg.method}`),
      }
    }
  }
}

export async function handleMcpJsonRpcRequest(
  payload: unknown,
  deps: {
    executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>
  }
): Promise<{
  statusCode: number
  body: unknown | null
  negotiatedProtocolVersion?: string
}> {
  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > 20) {
      return {
        statusCode: 400,
        body: jsonRpcError(null, -32600, "Invalid JSON-RPC batch size"),
      }
    }
    let negotiatedProtocolVersion: string | undefined
    const responses: JsonRpcResponse[] = []
    for (const item of payload) {
      const handled = await processSingleJsonRpcMessage(item, deps)
      if (handled.negotiatedProtocolVersion) {
        negotiatedProtocolVersion = handled.negotiatedProtocolVersion
      }
      if (handled.response) {
        responses.push(handled.response)
      }
    }
    if (responses.length === 0) {
      return { statusCode: 202, body: null, negotiatedProtocolVersion }
    }
    return { statusCode: 200, body: responses, negotiatedProtocolVersion }
  }

  if (!payload || typeof payload !== "object") {
    return {
      statusCode: 400,
      body: jsonRpcError(null, -32700, "Parse error"),
    }
  }

  const handled = await processSingleJsonRpcMessage(payload, deps)
  if (!handled.response) {
    return {
      statusCode: 202,
      body: null,
      negotiatedProtocolVersion: handled.negotiatedProtocolVersion,
    }
  }
  return {
    statusCode: 200,
    body: handled.response,
    negotiatedProtocolVersion: handled.negotiatedProtocolVersion,
  }
}
