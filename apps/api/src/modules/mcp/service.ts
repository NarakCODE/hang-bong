import { randomBytes, timingSafeEqual } from "node:crypto"
import { and, eq } from "drizzle-orm"
import type { FastifyRequest } from "fastify"
import { z } from "zod"

import {
  ERROR_CODES,
  analyticsQuerySchema,
  fulfillBodySchema,
  hasStorePermission,
  orderListQuerySchema,
  productStatusFilterSchema,
  stockAdjustmentBodySchema,
  type StorePermission,
} from "@hangbong/contracts"
import { getDb, oauthAccounts, sha256Hex, users } from "@hangbong/db"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import { signJwt, verifyJwt, type AuthMethod } from "../../lib/jwt.js"
import { redis } from "../../lib/redis.js"
import { loadUserAuth, type CachedUserAuth } from "../../middleware/auth-merchant.js"
import { assertStoreMember } from "../../middleware/rbac.js"
import { loginUser, verifyMfa } from "../auth/service.js"
import { adjustStock, listProducts } from "../catalog/service.js"
import { listStoreCustomers } from "../customers/service.js"
import { getOrder, getStoreAnalytics, listStoreOrders, fulfillOrder } from "../orders/service.js"
import { listMyStores } from "../stores/service.js"
import {
  escapeHtml,
  hasMcpScopeForTool,
  isAllowedMcpRedirectUri,
  isGoogleManagedRedirectUri,
  isValidExternalMcpClientId,
  parseMcpScopes,
  verifyPkceS256,
} from "./pure.js"

const db = getDb()

const CLIENT_TTL_SECONDS = 30 * 24 * 60 * 60
const AUTH_CODE_TTL_SECONDS = 5 * 60
const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60
const ACCESS_TOKEN_TTL_SECONDS = 60 * 60
const GOOGLE_TOKENINFO_CACHE_TTL_SECONDS = 60

interface RegisteredMcpClient {
  clientId: string
  clientName: string
  redirectUris: string[]
  tokenEndpointAuthMethod: "none" | "client_secret_post" | "client_secret_basic"
  secretHash: string | null
  createdAt: number
  isGooglePkceClient?: boolean
}

interface StoredAuthorizationCode {
  clientId: string
  redirectUri: string
  codeChallenge: string
  scope: string
  resource: string | null
  userId: string
  sessionVersion: number
  amr: AuthMethod[]
  isGooglePkceClient?: boolean
}

interface StoredRefreshToken {
  clientId: string
  scope: string
  userId: string
  sessionVersion: number
  amr: AuthMethod[]
  isGooglePkceClient?: boolean
}

export class McpOAuthError extends Error {
  readonly errorCode: string
  readonly statusCode: number
  constructor(errorCode: string, message: string, statusCode = 400) {
    super(message)
    this.errorCode = errorCode
    this.statusCode = statusCode
  }
}

function clientKey(clientId: string): string {
  return `mcp:oauth:client:${clientId}`
}

function authCodeKey(code: string): string {
  return `mcp:oauth:code:${sha256Hex(code)}`
}

function refreshTokenKey(token: string): string {
  return `mcp:oauth:refresh:${sha256Hex(token)}`
}

function googleTokenCacheKey(token: string): string {
  return `mcp:google:token:${sha256Hex(token)}`
}

export async function registerOAuthClient(rawBody: unknown): Promise<{
  client_id: string
  client_secret?: string
  client_id_issued_at: number
  client_secret_expires_at: number
  client_name: string
  redirect_uris: string[]
  token_endpoint_auth_method: "none" | "client_secret_post" | "client_secret_basic"
  grant_types: string[]
  response_types: string[]
}> {
  const parsed = z
    .object({
      client_name: z.string().trim().min(1).max(120).optional(),
      redirect_uris: z.array(z.string().trim().min(1).max(2048)).min(1).max(10),
      token_endpoint_auth_method: z
        .enum(["none", "client_secret_post", "client_secret_basic"])
        .optional(),
    })
    .safeParse(rawBody)

  if (!parsed.success) {
    throw new McpOAuthError(
      "invalid_client_metadata",
      "Invalid dynamic client registration payload",
      400
    )
  }

  for (const uri of parsed.data.redirect_uris) {
    if (!isAllowedMcpRedirectUri(uri, env.MCP_ALLOWED_REDIRECT_URIS)) {
      throw new McpOAuthError(
        "invalid_redirect_uri",
        `Redirect URI is not allowed: ${uri}`,
        400
      )
    }
  }

  const clientId = `hbmcp_${randomBytes(16).toString("hex")}`
  const method = parsed.data.token_endpoint_auth_method ?? "none"
  const clientSecret =
    method === "none" ? undefined : `hbmcs_${randomBytes(24).toString("hex")}`
  const nowSec = Math.floor(Date.now() / 1000)

  const record: RegisteredMcpClient = {
    clientId,
    clientName: parsed.data.client_name ?? "Gemini MCP Client",
    redirectUris: parsed.data.redirect_uris,
    tokenEndpointAuthMethod: method,
    secretHash: clientSecret ? sha256Hex(clientSecret) : null,
    createdAt: nowSec,
  }

  await redis.set(
    clientKey(clientId),
    JSON.stringify(record),
    "EX",
    CLIENT_TTL_SECONDS
  )

  return {
    client_id: clientId,
    ...(clientSecret ? { client_secret: clientSecret } : {}),
    client_id_issued_at: nowSec,
    client_secret_expires_at: 0,
    client_name: record.clientName,
    redirect_uris: record.redirectUris,
    token_endpoint_auth_method: method,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  }
}

export async function loadOAuthClient(
  clientId: string
): Promise<RegisteredMcpClient | null> {
  if (!clientId || clientId.length > 256) return null
  if (env.MCP_OAUTH_CLIENT_ID && clientId === env.MCP_OAUTH_CLIENT_ID) {
    const allowedExtras = (env.MCP_ALLOWED_REDIRECT_URIS ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    return {
      clientId: env.MCP_OAUTH_CLIENT_ID,
      clientName: "HangBong Configured MCP Client",
      redirectUris: allowedExtras,
      tokenEndpointAuthMethod: env.MCP_OAUTH_CLIENT_SECRET
        ? "client_secret_post"
        : "none",
      secretHash: env.MCP_OAUTH_CLIENT_SECRET
        ? sha256Hex(env.MCP_OAUTH_CLIENT_SECRET)
        : null,
      createdAt: 0,
    }
  }

  const raw = await redis.get(clientKey(clientId))
  if (!raw) return null
  try {
    return JSON.parse(raw) as RegisteredMcpClient
  } catch {
    return null
  }
}

export function isRedirectUriValidForClient(
  client: RegisteredMcpClient,
  redirectUri: string
): boolean {
  if (!isAllowedMcpRedirectUri(redirectUri, env.MCP_ALLOWED_REDIRECT_URIS)) {
    return false
  }
  if (client.redirectUris.length === 0) {
    // Static env client without explicit CSV uses standard Gemini/loopback allowlist
    return client.clientId === env.MCP_OAUTH_CLIENT_ID
  }
  return client.redirectUris.includes(redirectUri)
}

export async function resolveAuthorizeClient(
  clientId: string,
  redirectUri: string
): Promise<RegisteredMcpClient | null> {
  const registered = await loadOAuthClient(clientId)
  if (registered) {
    return isRedirectUriValidForClient(registered, redirectUri)
      ? registered
      : null
  }
  if (
    isValidExternalMcpClientId(clientId) &&
    isGoogleManagedRedirectUri(redirectUri)
  ) {
    const parsedHost = new URL(redirectUri).hostname.toLowerCase()
    const clientName =
      parsedHost === "vertexaisearch.cloud.google.com"
        ? "Google Vertex AI Search"
        : `Google OAuth Client (${clientId.slice(0, 24)})`
    return {
      clientId,
      clientName,
      redirectUris: [redirectUri],
      tokenEndpointAuthMethod: "none",
      secretHash: null,
      createdAt: 0,
      isGooglePkceClient: true,
    }
  }
  return null
}

function verifyClientSecret(
  client: RegisteredMcpClient,
  providedSecret: string | undefined
): boolean {
  if (!client.secretHash) return true
  if (!providedSecret) return false
  const left = Buffer.from(sha256Hex(providedSecret))
  const right = Buffer.from(client.secretHash)
  return left.length === right.length && timingSafeEqual(left, right)
}

export async function createAuthorizationCode(input: {
  clientId: string
  redirectUri: string
  codeChallenge: string
  scope: string
  resource: string | null
  user: CachedUserAuth
  amr: AuthMethod[]
  isGooglePkceClient?: boolean
}): Promise<string> {
  if (input.user.approvalStatus !== "approved") {
    throw new McpOAuthError(
      "access_denied",
      "Your HangBong account is pending approval",
      403
    )
  }
  const code = randomBytes(32).toString("base64url")
  const stored: StoredAuthorizationCode = {
    clientId: input.clientId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    scope: input.scope,
    resource: input.resource,
    userId: input.user.id,
    sessionVersion: input.user.sessionVersion,
    amr: input.amr,
    isGooglePkceClient: input.isGooglePkceClient,
  }
  await redis.set(
    authCodeKey(code),
    JSON.stringify(stored),
    "EX",
    AUTH_CODE_TTL_SECONDS
  )
  return code
}

async function issueOAuthTokensForUser(input: {
  clientId: string
  scope: string
  user: CachedUserAuth
  amr: AuthMethod[]
  isGooglePkceClient?: boolean
}) {
  const grantedScopes = parseMcpScopes(input.scope)
  const normalizedScope = grantedScopes.join(" ")
  // MCP OAuth tokens are strictly isolated from REST APIs via typ="mcp_access" and stripped of platform admin claims.
  const accessToken = signJwt(
    {
      sub: input.user.id,
      email: input.user.email,
      platformRole: "user",
      mfaEnabled: false,
      amr: [],
      typ: "mcp_access",
      sv: input.user.sessionVersion,
      scope: grantedScopes,
    },
    ACCESS_TOKEN_TTL_SECONDS
  )
  const refreshToken = `hbmrt_${randomBytes(32).toString("base64url")}`
  const storedRefresh: StoredRefreshToken = {
    clientId: input.clientId,
    scope: normalizedScope,
    userId: input.user.id,
    sessionVersion: input.user.sessionVersion,
    amr: input.amr,
    isGooglePkceClient: input.isGooglePkceClient,
  }
  await redis.set(
    refreshTokenKey(refreshToken),
    JSON.stringify(storedRefresh),
    "EX",
    REFRESH_TOKEN_TTL_SECONDS
  )
  return {
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: normalizedScope,
  }
}

export async function exchangeAuthorizationCode(input: {
  clientId: string
  clientSecret?: string
  code: string
  redirectUri: string
  codeVerifier: string
}) {
  const rawCode = await redis.getdel(authCodeKey(input.code))
  if (!rawCode) {
    throw new McpOAuthError(
      "invalid_grant",
      "Authorization code is invalid or expired"
    )
  }
  const stored = JSON.parse(rawCode) as StoredAuthorizationCode
  if (
    stored.clientId !== input.clientId ||
    stored.redirectUri !== input.redirectUri
  ) {
    throw new McpOAuthError(
      "invalid_grant",
      "Authorization code client or redirect URI mismatch"
    )
  }
  if (!stored.isGooglePkceClient) {
    const client = await loadOAuthClient(input.clientId)
    if (!client || !verifyClientSecret(client, input.clientSecret)) {
      throw new McpOAuthError(
        "invalid_client",
        "Invalid client credentials",
        401
      )
    }
  }
  if (!verifyPkceS256(input.codeVerifier, stored.codeChallenge)) {
    throw new McpOAuthError("invalid_grant", "Invalid PKCE code verifier")
  }

  const user = await loadUserAuth(stored.userId)
  if (
    !user ||
    user.sessionVersion !== stored.sessionVersion ||
    user.approvalStatus !== "approved"
  ) {
    throw new McpOAuthError("invalid_grant", "User session is no longer valid")
  }

  return issueOAuthTokensForUser({
    clientId: stored.clientId,
    scope: stored.scope,
    user,
    amr: stored.amr,
    isGooglePkceClient: stored.isGooglePkceClient,
  })
}

export async function exchangeRefreshToken(input: {
  clientId: string
  clientSecret?: string
  refreshToken: string
}) {
  const rawRefresh = await redis.getdel(refreshTokenKey(input.refreshToken))
  if (!rawRefresh) {
    throw new McpOAuthError("invalid_grant", "Refresh token is invalid or expired")
  }
  const stored = JSON.parse(rawRefresh) as StoredRefreshToken
  if (stored.clientId !== input.clientId) {
    throw new McpOAuthError("invalid_grant", "Refresh token client mismatch")
  }
  if (!stored.isGooglePkceClient) {
    const client = await loadOAuthClient(input.clientId)
    if (!client || !verifyClientSecret(client, input.clientSecret)) {
      throw new McpOAuthError(
        "invalid_client",
        "Invalid client credentials",
        401
      )
    }
  }
  const user = await loadUserAuth(stored.userId)
  if (
    !user ||
    user.sessionVersion !== stored.sessionVersion ||
    user.approvalStatus !== "approved"
  ) {
    throw new McpOAuthError("invalid_grant", "User session is no longer valid")
  }
  return issueOAuthTokensForUser({
    clientId: stored.clientId,
    scope: stored.scope,
    user,
    amr: stored.amr,
    isGooglePkceClient: stored.isGooglePkceClient,
  })
}

export interface McpPrincipal {
  user: CachedUserAuth
  scopes: string[]
}

async function resolveUserFromGoogleAccessToken(
  token: string
): Promise<McpPrincipal | null> {
  if (!env.GOOGLE_CLIENT_ID) return null
  const cacheKey = googleTokenCacheKey(token)
  const cachedUserId = await redis.get(cacheKey).catch(() => null)
  if (cachedUserId) {
    const user = await loadUserAuth(cachedUserId)
    return user && user.approvalStatus === "approved" && !user.mfaEnabled
      ? { user, scopes: ["mcp:read", "mcp:write"] }
      : null
  }

  let res: Response
  try {
    res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`,
      { signal: AbortSignal.timeout(4000) }
    )
  } catch {
    return null
  }
  if (!res.ok) return null
  const info = (await res.json().catch(() => null)) as {
    email?: string
    email_verified?: string | boolean
    aud?: string
    azp?: string
    expires_in?: string | number
  } | null
  if (!info || typeof info.email !== "string") return null
  const emailVerified =
    info.email_verified === "true" || info.email_verified === true
  if (!emailVerified) return null
  if (
    info.aud !== env.GOOGLE_CLIENT_ID &&
    info.azp !== env.GOOGLE_CLIENT_ID
  ) {
    return null
  }
  const [userRow] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(
      oauthAccounts,
      and(
        eq(oauthAccounts.userId, users.id),
        eq(oauthAccounts.provider, "google")
      )
    )
    .where(eq(users.email, info.email.toLowerCase()))
    .limit(1)
  if (!userRow) return null
  const user = await loadUserAuth(userRow.id)
  if (!user || user.approvalStatus !== "approved" || user.mfaEnabled) {
    return null
  }

  const expiresIn = Number(info.expires_in)
  const ttl =
    Number.isFinite(expiresIn) && expiresIn > 0
      ? Math.min(GOOGLE_TOKENINFO_CACHE_TTL_SECONDS, Math.floor(expiresIn))
      : GOOGLE_TOKENINFO_CACHE_TTL_SECONDS
  if (ttl > 0) {
    await redis.set(cacheKey, user.id, "EX", ttl).catch(() => undefined)
  }
  return { user, scopes: ["mcp:read", "mcp:write"] }
}

export async function resolveUserFromCookie(
  request: FastifyRequest
): Promise<{ user: CachedUserAuth; amr: AuthMethod[] } | null> {
  const token = request.cookies.hb_session
  if (!token) return null
  try {
    const claims = verifyJwt(token)
    if (claims.typ !== "access") return null
    if (claims.jti && (await redis.exists(`jwt:revoked:${claims.jti}`))) {
      return null
    }
    const user = await loadUserAuth(claims.sub)
    if (
      !user ||
      user.sessionVersion !== claims.sv ||
      user.approvalStatus !== "approved"
    ) {
      return null
    }
    return { user, amr: claims.amr }
  } catch {
    return null
  }
}

export async function resolveMcpPrincipal(
  request: FastifyRequest
): Promise<McpPrincipal | null> {
  const authHeader = request.headers.authorization
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return null
  }
  const token = authHeader.slice("Bearer ".length).trim()
  if (!token) return null

  try {
    const claims = verifyJwt(token)
    if (claims.typ !== "mcp_access" && claims.typ !== "access") return null
    if (claims.jti && (await redis.exists(`jwt:revoked:${claims.jti}`))) {
      return null
    }
    const user = await loadUserAuth(claims.sub)
    if (
      !user ||
      user.sessionVersion !== claims.sv ||
      user.approvalStatus !== "approved"
    ) {
      return null
    }
    const scopes =
      claims.typ === "mcp_access"
        ? (claims.scope ?? ["mcp:read"])
        : ["mcp:read", "mcp:write"]
    return { user, scopes }
  } catch {
    return resolveUserFromGoogleAccessToken(token)
  }
}

export async function authenticateAuthorizeCredentials(input: {
  email?: string
  password?: string
  challengeToken?: string
  mfaCode?: string
}): Promise<
  | { kind: "authenticated"; user: CachedUserAuth; amr: AuthMethod[] }
  | { kind: "mfa_required"; challengeToken: string }
> {
  if (input.challengeToken && input.mfaCode) {
    const result = await verifyMfa({
      challengeToken: input.challengeToken,
      code: input.mfaCode,
    })
    const user = await loadUserAuth(result.user.id)
    if (!user || user.approvalStatus !== "approved") {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Your HangBong account is pending approval"
      )
    }
    const claims = verifyJwt(result.accessToken)
    return { kind: "authenticated", user, amr: claims.amr }
  }

  const email = input.email?.trim() ?? ""
  const password = input.password ?? ""
  const loginRes = await loginUser({ email, password })
  if (loginRes.mfaRequired) {
    return { kind: "mfa_required", challengeToken: loginRes.challengeToken }
  }
  const user = await loadUserAuth(loginRes.user.id)
  if (!user || user.approvalStatus !== "approved") {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Your HangBong account is pending approval"
    )
  }
  const claims = verifyJwt(loginRes.accessToken)
  return { kind: "authenticated", user, amr: claims.amr }
}

async function assertToolStorePermission(
  storeId: string,
  user: CachedUserAuth,
  permission: StorePermission,
  isWrite: boolean
): Promise<void> {
  if (user.approvalStatus !== "approved") {
    throw new AppError(ERROR_CODES.FORBIDDEN, 403, "User account not approved")
  }
  const member = await assertStoreMember(storeId, user.id)
  if (!hasStorePermission(member.role, permission)) {
    throw new AppError(ERROR_CODES.FORBIDDEN, 403, "Store permission denied")
  }
  if (isWrite && member.storeStatus === "suspended") {
    throw new AppError(
      ERROR_CODES.STORE_SUSPENDED,
      403,
      "Suspended stores cannot be changed"
    )
  }
}

export async function executeMcpTool(
  principal: McpPrincipal,
  name: string,
  rawArgs: Record<string, unknown>
): Promise<unknown> {
  if (!hasMcpScopeForTool(principal.scopes, name)) {
    throw new AppError(
      ERROR_CODES.FORBIDDEN,
      403,
      "Insufficient MCP OAuth scope for this tool"
    )
  }
  const { user } = principal
  switch (name) {
    case "list_stores": {
      const stores = await listMyStores(user.id)
      return { stores }
    }
    case "get_store_analytics": {
      const args = z
        .object({
          storeId: z.uuid(),
          range: analyticsQuerySchema.shape.range.optional().default("today"),
        })
        .parse(rawArgs)
      await assertToolStorePermission(
        args.storeId,
        user,
        "analytics:view",
        false
      )
      return getStoreAnalytics(args.storeId, args.range)
    }
    case "list_orders": {
      const args = z
        .object({
          storeId: z.uuid(),
          status: orderListQuerySchema.shape.status.optional(),
          limit: z.number().int().min(1).max(50).optional().default(20),
          cursor: z.string().min(1).max(256).optional(),
        })
        .parse(rawArgs)
      await assertToolStorePermission(args.storeId, user, "orders:view", false)
      return listStoreOrders(args.storeId, {
        status: args.status,
        limit: args.limit,
        cursor: args.cursor,
      })
    }
    case "get_order": {
      const args = z
        .object({
          storeId: z.uuid(),
          orderId: z.uuid(),
        })
        .parse(rawArgs)
      await assertToolStorePermission(args.storeId, user, "orders:view", false)
      return getOrder(args.storeId, args.orderId)
    }
    case "list_products": {
      const args = z
        .object({
          storeId: z.uuid(),
          q: z.string().trim().max(100).optional(),
          status: productStatusFilterSchema.optional().default("all"),
          page: z.number().int().min(1).max(1_000_000).optional(),
          limit: z.number().int().min(1).max(50).optional().default(20),
        })
        .parse(rawArgs)
      await assertToolStorePermission(args.storeId, user, "catalog:view", false)
      return listProducts(args.storeId, {
        q: args.q,
        status: args.status,
        page: args.page,
        limit: args.limit,
      })
    }
    case "list_customers": {
      const args = z
        .object({
          storeId: z.uuid(),
          q: z.string().trim().max(100).optional(),
          status: z.enum(["active", "archived", "all"]).optional().default("active"),
          page: z.number().int().min(1).max(1_000_000).optional(),
          limit: z.number().int().min(1).max(50).optional().default(20),
        })
        .parse(rawArgs)
      await assertToolStorePermission(
        args.storeId,
        user,
        "customers:view",
        false
      )
      return listStoreCustomers(args.storeId, {
        q: args.q,
        status: args.status,
        page: args.page,
        limit: args.limit,
      })
    }
    case "fulfill_order": {
      const args = fulfillBodySchema
        .extend({
          storeId: z.uuid(),
          orderId: z.uuid(),
        })
        .parse(rawArgs)
      await assertToolStorePermission(
        args.storeId,
        user,
        "orders:fulfill",
        true
      )
      return fulfillOrder(args.storeId, args.orderId, {
        status: args.status,
        deliveryProviderId: args.deliveryProviderId,
        trackingNumber: args.trackingNumber,
        trackingUrl: args.trackingUrl,
      })
    }
    case "adjust_stock": {
      const args = stockAdjustmentBodySchema
        .extend({
          storeId: z.uuid(),
          delta: z
            .number()
            .int()
            .min(-10_000)
            .max(10_000)
            .refine((val) => val !== 0, { message: "Delta must be non-zero" }),
        })
        .parse(rawArgs)
      await assertToolStorePermission(
        args.storeId,
        user,
        "inventory:adjust",
        true
      )
      return adjustStock(args.storeId, user.id, {
        variantId: args.variantId,
        delta: args.delta,
        reason: args.reason,
        note: args.note,
      })
    }
    default:
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, `Unknown tool: ${name}`)
  }
}

export function renderAuthorizeHtml(input: {
  clientName: string
  redirectOrigin: string
  scope: string
  csrfToken: string
  oauthParams: {
    client_id: string
    redirect_uri: string
    response_type: string
    state?: string
    scope: string
    code_challenge: string
    code_challenge_method: string
    resource?: string
  }
  signedInUser?: CachedUserAuth | null
  mfaChallengeToken?: string
  errorMessage?: string
}): string {
  const hiddenInputs = [
    `<input type="hidden" name="csrfToken" value="${escapeHtml(input.csrfToken)}" />`,
    `<input type="hidden" name="client_id" value="${escapeHtml(input.oauthParams.client_id)}" />`,
    `<input type="hidden" name="redirect_uri" value="${escapeHtml(input.oauthParams.redirect_uri)}" />`,
    `<input type="hidden" name="response_type" value="${escapeHtml(input.oauthParams.response_type)}" />`,
    input.oauthParams.state
      ? `<input type="hidden" name="state" value="${escapeHtml(input.oauthParams.state)}" />`
      : "",
    `<input type="hidden" name="scope" value="${escapeHtml(input.oauthParams.scope)}" />`,
    `<input type="hidden" name="code_challenge" value="${escapeHtml(input.oauthParams.code_challenge)}" />`,
    `<input type="hidden" name="code_challenge_method" value="${escapeHtml(input.oauthParams.code_challenge_method)}" />`,
    input.oauthParams.resource
      ? `<input type="hidden" name="resource" value="${escapeHtml(input.oauthParams.resource)}" />`
      : "",
    input.mfaChallengeToken
      ? `<input type="hidden" name="challengeToken" value="${escapeHtml(input.mfaChallengeToken)}" />`
      : "",
  ]
    .filter(Boolean)
    .join("\n")

  const errorBanner = input.errorMessage
    ? `<div class="err">${escapeHtml(input.errorMessage)}</div>`
    : ""

  const formBody = input.mfaChallengeToken
    ? `<label>6-digit authenticator code<input name="mfaCode" type="text" inputmode="numeric" pattern="[0-9]{6}" required autofocus autocomplete="one-time-code" /></label>
       <div class="actions">
         <button type="submit" name="decision" value="approve" class="btn primary">Verify &amp; authorize</button>
         <button type="submit" name="decision" value="deny" class="btn secondary" formnovalidate>Deny</button>
       </div>`
    : input.signedInUser
      ? `<div class="account">Signed in as <strong>${escapeHtml(input.signedInUser.displayName)}</strong>${
          input.signedInUser.email
            ? ` (${escapeHtml(input.signedInUser.email)})`
            : ""
        }</div>
         <div class="actions">
           <button type="submit" name="decision" value="approve" class="btn primary">Authorize access</button>
           <button type="submit" name="decision" value="deny" class="btn secondary">Deny</button>
         </div>`
      : `<label>Email<input name="email" type="email" required autocomplete="email" /></label>
         <label>Password<input name="password" type="password" required autocomplete="current-password" /></label>
         <div class="actions">
           <button type="submit" name="decision" value="approve" class="btn primary">Sign in &amp; authorize</button>
           <button type="submit" name="decision" value="deny" class="btn secondary" formnovalidate>Deny</button>
         </div>`

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Authorize HangBong MCP</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}
.card{width:100%;max-width:420px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:24px}
h1{margin:0 0 8px;font-size:18px;font-weight:600}
p{margin:0 0 16px;font-size:14px;color:#475569;line-height:1.45}
.meta{background:#f1f5f9;border-radius:8px;padding:12px;font-size:13px;margin-bottom:16px;color:#334155}
.account{background:#f1f5f9;border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:14px}
.err{background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:14px}
label{display:block;font-size:13px;font-weight:500;margin-bottom:12px}
input[type=email],input[type=password],input[type=text]{display:block;width:100%;margin-top:6px;padding:9px 11px;border:1px solid #cbd5e1;border-radius:8px;font-size:14px}
.actions{display:flex;gap:10px;margin-top:16px}
.btn{flex:1;padding:10px 14px;border-radius:8px;font-size:14px;font-weight:500;cursor:pointer;border:1px solid transparent}
.primary{background:#2563eb;color:#fff}
.secondary{background:#fff;color:#334155;border-color:#cbd5e1}
</style>
</head>
<body>
<div class="card">
  <h1>Connect ${escapeHtml(input.clientName)} to HangBong</h1>
  <p>This client is requesting MCP access to your HangBong stores, orders, products, and fulfillment tools.</p>
  <div class="meta">
    <div><strong>Redirect target:</strong> ${escapeHtml(input.redirectOrigin)}</div>
    <div><strong>Scopes:</strong> ${escapeHtml(input.scope || "mcp:read mcp:write")}</div>
  </div>
  ${errorBanner}
  <form method="post" action="/mcp/oauth/authorize">
    ${hiddenInputs}
    ${formBody}
  </form>
</div>
</body>
</html>`
}
