import { randomBytes, timingSafeEqual } from "node:crypto"
import type { FastifyReply, FastifyRequest } from "fastify"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"
import type { ZodApp } from "../../types.js"
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  handleMcpJsonRpcRequest,
  resolveMcpOrigin,
} from "./pure.js"
import {
  McpOAuthError,
  authenticateAuthorizeCredentials,
  createAuthorizationCode,
  exchangeAuthorizationCode,
  exchangeRefreshToken,
  executeMcpTool,
  isRedirectUriValidForClient,
  loadOAuthClient,
  registerOAuthClient,
  renderAuthorizeHtml,
  resolveMcpPrincipal,
  resolveUserFromCookie,
} from "./service.js"

const CSRF_COOKIE_NAME = "hb_mcp_csrf"

function getOrigin(request: FastifyRequest): string {
  return resolveMcpOrigin({
    apiPublicUrl: env.API_PUBLIC_URL,
    nodeEnv: env.NODE_ENV,
    forwardedProto: request.headers["x-forwarded-proto"],
    forwardedHost: request.headers["x-forwarded-host"],
    host: request.headers.host,
  })
}

function sendUnauthorized(request: FastifyRequest, reply: FastifyReply) {
  const origin = getOrigin(request)
  return reply
    .code(401)
    .header(
      "WWW-Authenticate",
      `Bearer realm="HangBong MCP", resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`
    )
    .header("cache-control", "no-store")
    .send({
      error: "unauthorized",
      error_description: "Valid Bearer token required for HangBong MCP",
    })
}

function buildRedirectWithParams(
  baseUri: string,
  params: Record<string, string | undefined>
): string {
  const target = new URL(baseUri)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value.length > 0) {
      target.searchParams.set(key, value)
    }
  }
  return target.toString()
}

function parseBasicClientAuth(
  authHeader: string | undefined
): { clientId?: string; clientSecret?: string } {
  if (!authHeader || !authHeader.startsWith("Basic ")) return {}
  const decoded = Buffer.from(authHeader.slice("Basic ".length).trim(), "base64")
    .toString("utf8")
  const colonIdx = decoded.indexOf(":")
  if (colonIdx === -1) return {}
  try {
    return {
      clientId: decodeURIComponent(decoded.slice(0, colonIdx)),
      clientSecret: decodeURIComponent(decoded.slice(colonIdx + 1)),
    }
  } catch {
    return {
      clientId: decoded.slice(0, colonIdx),
      clientSecret: decoded.slice(colonIdx + 1),
    }
  }
}

function verifyCsrfToken(
  cookieVal: string | undefined,
  bodyVal: string | undefined
): boolean {
  if (!cookieVal || !bodyVal || cookieVal.length !== bodyVal.length) {
    return false
  }
  return timingSafeEqual(Buffer.from(cookieVal), Buffer.from(bodyVal))
}

function setCsrfCookie(reply: FastifyReply, token: string): void {
  reply.setCookie(CSRF_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/mcp/oauth/authorize",
    maxAge: 600,
  })
}

function clearCsrfCookie(reply: FastifyReply): void {
  reply.clearCookie(CSRF_COOKIE_NAME, {
    path: "/mcp/oauth/authorize",
  })
}

function sendAuthorizePage(
  reply: FastifyReply,
  html: string,
  statusCode = 200
) {
  return reply
    .code(statusCode)
    .header("cache-control", "no-store")
    .header("x-frame-options", "DENY")
    .header(
      "content-security-policy",
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' https: http://localhost:* http://127.0.0.1:*; frame-ancestors 'none'; base-uri 'none'"
    )
    .type("text/html; charset=utf-8")
    .send(html)
}

export async function registerMcpRoutes(app: ZodApp): Promise<void> {
  await app.register(async (mcpApp) => {
    mcpApp.addContentTypeParser(
      "application/x-www-form-urlencoded",
      { parseAs: "string" },
      (_request, body, done) => {
        try {
          const text = typeof body === "string" ? body : ""
          const params = new URLSearchParams(text)
          const result: Record<string, string> = {}
          for (const [key, value] of params.entries()) {
            result[key] = value
          }
          done(null, result)
        } catch (err) {
          done(err instanceof Error ? err : new Error("Invalid form body"))
        }
      }
    )

    mcpApp.get(
      "/.well-known/oauth-protected-resource",
      { config: { rateLimit: false } },
      async (request, reply) => {
        reply.header("cache-control", "no-store")
        return buildProtectedResourceMetadata(getOrigin(request))
      }
    )

    mcpApp.get(
      "/.well-known/oauth-protected-resource/mcp",
      { config: { rateLimit: false } },
      async (request, reply) => {
        reply.header("cache-control", "no-store")
        return buildProtectedResourceMetadata(getOrigin(request))
      }
    )

    mcpApp.get(
      "/.well-known/oauth-authorization-server",
      { config: { rateLimit: false } },
      async (request, reply) => {
        reply.header("cache-control", "no-store")
        return buildAuthorizationServerMetadata(getOrigin(request))
      }
    )

    mcpApp.get(
      "/.well-known/openid-configuration",
      { config: { rateLimit: false } },
      async (request, reply) => {
        reply.header("cache-control", "no-store")
        return buildAuthorizationServerMetadata(getOrigin(request))
      }
    )

    mcpApp.post(
      "/mcp/oauth/register",
      { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
      async (request, reply) => {
        try {
          const registered = await registerOAuthClient(request.body)
          return reply
            .code(201)
            .header("cache-control", "no-store")
            .send(registered)
        } catch (error) {
          if (error instanceof McpOAuthError) {
            return reply.code(error.statusCode).send({
              error: error.errorCode,
              error_description: error.message,
            })
          }
          throw error
        }
      }
    )

    mcpApp.get(
      "/mcp/oauth/authorize",
      { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
      async (request, reply) => {
        const q = (request.query ?? {}) as Record<string, string | undefined>
        const clientId = q.client_id?.trim() ?? ""
        const redirectUri = q.redirect_uri?.trim() ?? ""
        const responseType = q.response_type?.trim() ?? ""
        const state = q.state
        const scope = q.scope?.trim() || "mcp:read mcp:write"
        const codeChallenge = q.code_challenge?.trim() ?? ""
        const codeChallengeMethod = q.code_challenge_method?.trim() ?? ""
        const resource = q.resource

        const client = await loadOAuthClient(clientId)
        if (!client || !isRedirectUriValidForClient(client, redirectUri)) {
          return reply
            .code(400)
            .header("cache-control", "no-store")
            .send({
              error: "invalid_request",
              error_description: "Unknown client_id or unauthorized redirect_uri",
            })
        }

        if (
          responseType !== "code" ||
          !codeChallenge ||
          codeChallengeMethod !== "S256"
        ) {
          return reply.redirect(
            buildRedirectWithParams(redirectUri, {
              error: "invalid_request",
              error_description:
                "Only response_type=code with code_challenge_method=S256 is supported",
              state,
            })
          )
        }

        const signedIn = await resolveUserFromCookie(request)
        const csrfToken = randomBytes(24).toString("hex")
        setCsrfCookie(reply, csrfToken)

        return sendAuthorizePage(
          reply,
          renderAuthorizeHtml({
            clientName: client.clientName,
            redirectOrigin: new URL(redirectUri).origin,
            scope,
            csrfToken,
            oauthParams: {
              client_id: clientId,
              redirect_uri: redirectUri,
              response_type: responseType,
              state,
              scope,
              code_challenge: codeChallenge,
              code_challenge_method: codeChallengeMethod,
              resource,
            },
            signedInUser: signedIn?.user ?? null,
          })
        )
      }
    )

    mcpApp.post(
      "/mcp/oauth/authorize",
      { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } },
      async (request, reply) => {
        const body = (request.body ?? {}) as Record<string, string | undefined>
        const clientId = body.client_id?.trim() ?? ""
        const redirectUri = body.redirect_uri?.trim() ?? ""
        const responseType = body.response_type?.trim() ?? ""
        const state = body.state
        const scope = body.scope?.trim() || "mcp:read mcp:write"
        const codeChallenge = body.code_challenge?.trim() ?? ""
        const codeChallengeMethod = body.code_challenge_method?.trim() ?? ""
        const resource = body.resource ?? null

        const client = await loadOAuthClient(clientId)
        if (!client || !isRedirectUriValidForClient(client, redirectUri)) {
          return reply
            .code(400)
            .header("cache-control", "no-store")
            .send({
              error: "invalid_request",
              error_description: "Unknown client_id or unauthorized redirect_uri",
            })
        }

        if (
          responseType !== "code" ||
          !codeChallenge ||
          codeChallengeMethod !== "S256"
        ) {
          return reply.redirect(
            buildRedirectWithParams(redirectUri, {
              error: "invalid_request",
              error_description:
                "Only response_type=code with code_challenge_method=S256 is supported",
              state,
            })
          )
        }

        const oauthParams = {
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: responseType,
          state,
          scope,
          code_challenge: codeChallenge,
          code_challenge_method: codeChallengeMethod,
          resource: resource ?? undefined,
        }

        if (!verifyCsrfToken(request.cookies[CSRF_COOKIE_NAME], body.csrfToken)) {
          const freshCsrf = randomBytes(24).toString("hex")
          setCsrfCookie(reply, freshCsrf)
          const cookieUser = await resolveUserFromCookie(request)
          return sendAuthorizePage(
            reply,
            renderAuthorizeHtml({
              clientName: client.clientName,
              redirectOrigin: new URL(redirectUri).origin,
              scope,
              csrfToken: freshCsrf,
              oauthParams,
              signedInUser: cookieUser?.user ?? null,
              errorMessage: "Authorization session expired. Please try again.",
            }),
            403
          )
        }

        if (body.decision === "deny") {
          clearCsrfCookie(reply)
          return reply.redirect(
            buildRedirectWithParams(redirectUri, {
              error: "access_denied",
              state,
            })
          )
        }

        try {
          const cookieUser =
            !body.email && !body.challengeToken
              ? await resolveUserFromCookie(request)
              : null

          let resolvedUser = cookieUser?.user ?? null
          let resolvedAmr = cookieUser?.amr ?? []

          if (!resolvedUser) {
            const authResult = await authenticateAuthorizeCredentials({
              email: body.email,
              password: body.password,
              challengeToken: body.challengeToken,
              mfaCode: body.mfaCode,
            })
            if (authResult.kind === "mfa_required") {
              const nextCsrf = randomBytes(24).toString("hex")
              setCsrfCookie(reply, nextCsrf)
              return sendAuthorizePage(
                reply,
                renderAuthorizeHtml({
                  clientName: client.clientName,
                  redirectOrigin: new URL(redirectUri).origin,
                  scope,
                  csrfToken: nextCsrf,
                  oauthParams,
                  mfaChallengeToken: authResult.challengeToken,
                })
              )
            }
            resolvedUser = authResult.user
            resolvedAmr = authResult.amr
          }

          const code = await createAuthorizationCode({
            clientId,
            redirectUri,
            codeChallenge,
            scope,
            resource,
            user: resolvedUser,
            amr: resolvedAmr,
          })
          clearCsrfCookie(reply)
          return reply.redirect(
            buildRedirectWithParams(redirectUri, { code, state })
          )
        } catch (error) {
          if (error instanceof McpOAuthError) {
            clearCsrfCookie(reply)
            return reply.redirect(
              buildRedirectWithParams(redirectUri, {
                error: error.errorCode,
                error_description: error.message,
                state,
              })
            )
          }
          const message =
            error instanceof AppError
              ? error.message
              : "Could not sign in. Please check your credentials."
          const nextCsrf = randomBytes(24).toString("hex")
          setCsrfCookie(reply, nextCsrf)
          return sendAuthorizePage(
            reply,
            renderAuthorizeHtml({
              clientName: client.clientName,
              redirectOrigin: new URL(redirectUri).origin,
              scope,
              csrfToken: nextCsrf,
              oauthParams,
              errorMessage: message,
            }),
            401
          )
        }
      }
    )

    mcpApp.post(
      "/mcp/oauth/token",
      { config: { rateLimit: { max: 60, timeWindow: "1 minute" } } },
      async (request, reply) => {
        reply.header("cache-control", "no-store")
        reply.header("pragma", "no-cache")
        const body = (request.body ?? {}) as Record<string, string | undefined>
        const basic = parseBasicClientAuth(request.headers.authorization)
        const clientId = (basic.clientId ?? body.client_id ?? "").trim()
        const clientSecret = basic.clientSecret ?? body.client_secret
        const grantType = (body.grant_type ?? "").trim()

        if (!clientId) {
          return reply.code(400).send({
            error: "invalid_request",
            error_description: "client_id is required",
          })
        }

        try {
          if (grantType === "authorization_code") {
            const code = (body.code ?? "").trim()
            const redirectUri = (body.redirect_uri ?? "").trim()
            const codeVerifier = (body.code_verifier ?? "").trim()
            if (!code || !redirectUri || !codeVerifier) {
              throw new McpOAuthError(
                "invalid_request",
                "code, redirect_uri, and code_verifier are required"
              )
            }
            const tokens = await exchangeAuthorizationCode({
              clientId,
              clientSecret,
              code,
              redirectUri,
              codeVerifier,
            })
            return reply.code(200).send(tokens)
          }

          if (grantType === "refresh_token") {
            const refreshToken = (body.refresh_token ?? "").trim()
            if (!refreshToken) {
              throw new McpOAuthError(
                "invalid_request",
                "refresh_token is required"
              )
            }
            const tokens = await exchangeRefreshToken({
              clientId,
              clientSecret,
              refreshToken,
            })
            return reply.code(200).send(tokens)
          }

          throw new McpOAuthError(
            "unsupported_grant_type",
            `Unsupported grant_type: ${grantType || "(missing)"}`
          )
        } catch (error) {
          if (error instanceof McpOAuthError) {
            return reply.code(error.statusCode).send({
              error: error.errorCode,
              error_description: error.message,
            })
          }
          throw error
        }
      }
    )

    mcpApp.post(
      "/mcp",
      { config: { rateLimit: { max: 120, timeWindow: "1 minute" } } },
      async (request, reply) => {
        const user = await resolveMcpPrincipal(request)
        if (!user) {
          return sendUnauthorized(request, reply)
        }
        const handled = await handleMcpJsonRpcRequest(request.body, {
          executeTool: (name, args) => executeMcpTool(user, name, args),
        })
        if (handled.negotiatedProtocolVersion) {
          reply.header("Mcp-Protocol-Version", handled.negotiatedProtocolVersion)
        }
        reply.header("cache-control", "no-store")
        if (handled.statusCode === 202 || handled.body === null) {
          return reply.code(202).send()
        }
        return reply
          .code(handled.statusCode)
          .type("application/json; charset=utf-8")
          .send(handled.body)
      }
    )

    mcpApp.get(
      "/mcp",
      { config: { rateLimit: false } },
      async (request, reply) => {
        const user = await resolveMcpPrincipal(request)
        if (!user) {
          return sendUnauthorized(request, reply)
        }
        return reply
          .code(405)
          .header("Allow", "POST, DELETE, OPTIONS")
          .type("application/json; charset=utf-8")
          .send({
            jsonrpc: "2.0",
            error: {
              code: -32000,
              message: "Standalone SSE GET stream is not supported",
            },
            id: null,
          })
      }
    )

    mcpApp.delete(
      "/mcp",
      { config: { rateLimit: false } },
      async (request, reply) => {
        const user = await resolveMcpPrincipal(request)
        if (!user) {
          return sendUnauthorized(request, reply)
        }
        return reply.code(204).send()
      }
    )
  })
}
