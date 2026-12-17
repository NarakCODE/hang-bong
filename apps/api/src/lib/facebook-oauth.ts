import { ERROR_CODES } from "@hangbong/contracts"

import { env } from "../env.js"
import { AppError } from "./errors.js"
import {
  computeFacebookAppSecretProof,
  deriveFacebookDisplayName,
  extractFacebookPictureUrl,
  normalizeFacebookEmail,
  normalizeFacebookScopes,
  resolveFacebookRedirectUriWithConfig,
} from "./facebook-oauth-pure.js"

export type FacebookProfile = {
  id: string
  email: string | null
  name: string
  picture: string | null
}

export function isFacebookOAuthConfigured(): boolean {
  return Boolean(env.FACEBOOK_CLIENT_ID && env.FACEBOOK_CLIENT_SECRET)
}

export function resolveFacebookRedirectUri(requested?: string): string {
  const resolved = resolveFacebookRedirectUriWithConfig(
    {
      facebookRedirectUri: env.FACEBOOK_REDIRECT_URI,
      miniAppBaseUrl: env.MINI_APP_BASE_URL,
      corsOrigin: env.CORS_ORIGIN,
      nodeEnv: env.NODE_ENV,
    },
    requested
  )
  if (!resolved.ok) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, 400, resolved.message)
  }
  return resolved.redirectUri
}

export function buildFacebookAuthUrl(input: {
  state: string
  redirectUri: string
}): string {
  if (!env.FACEBOOK_CLIENT_ID) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Facebook sign-in is not configured"
    )
  }
  const url = new URL(
    `https://www.facebook.com/${encodeURIComponent(env.FACEBOOK_GRAPH_API_VERSION)}/dialog/oauth`
  )
  url.searchParams.set("client_id", env.FACEBOOK_CLIENT_ID)
  url.searchParams.set("redirect_uri", input.redirectUri)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("scope", normalizeFacebookScopes(env.FACEBOOK_OAUTH_SCOPES))
  url.searchParams.set("state", input.state)
  return url.toString()
}

export async function exchangeFacebookCode(
  input: {
    code: string
    redirectUri: string
  },
  deps?: {
    fetchImpl?: typeof fetch
    clientId?: string
    clientSecret?: string
    graphVersion?: string
  }
): Promise<{ accessToken: string }> {
  const clientId = deps?.clientId ?? env.FACEBOOK_CLIENT_ID
  const clientSecret = deps?.clientSecret ?? env.FACEBOOK_CLIENT_SECRET
  const graphVersion = deps?.graphVersion ?? env.FACEBOOK_GRAPH_API_VERSION
  const doFetch = deps?.fetchImpl ?? fetch

  if (!clientId || !clientSecret) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Facebook sign-in is not configured"
    )
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: input.redirectUri,
    code: input.code,
  })

  let response: Response
  try {
    response = await doFetch(
      `https://graph.facebook.com/${encodeURIComponent(graphVersion)}/oauth/access_token`,
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body: body.toString(),
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      }
    )
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not reach Facebook authentication servers"
    )
  }

  const payload = (await response.json().catch(() => null)) as {
    access_token?: unknown
    error?: unknown
  } | null

  if (
    !response.ok ||
    !payload ||
    payload.error ||
    typeof payload.access_token !== "string" ||
    payload.access_token.trim().length === 0
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Facebook sign-in could not be completed"
    )
  }

  return { accessToken: payload.access_token.trim() }
}

export async function fetchFacebookProfile(
  accessToken: string,
  deps?: {
    fetchImpl?: typeof fetch
    clientSecret?: string
    graphVersion?: string
  }
): Promise<FacebookProfile> {
  const clientSecret = deps?.clientSecret ?? env.FACEBOOK_CLIENT_SECRET
  const graphVersion = deps?.graphVersion ?? env.FACEBOOK_GRAPH_API_VERSION
  const doFetch = deps?.fetchImpl ?? fetch

  if (!clientSecret) {
    throw new AppError(
      ERROR_CODES.OAUTH_NOT_CONFIGURED,
      503,
      "Facebook sign-in is not configured"
    )
  }

  const url = new URL(
    `https://graph.facebook.com/${encodeURIComponent(graphVersion)}/me`
  )
  url.searchParams.set(
    "fields",
    "id,name,first_name,last_name,email,picture.type(large){url,is_silhouette}"
  )
  url.searchParams.set(
    "appsecret_proof",
    computeFacebookAppSecretProof(accessToken, clientSecret)
  )

  let response: Response
  try {
    response = await doFetch(url.toString(), {
      method: "GET",
      headers: {
        authorization: `Bearer ${accessToken}`,
        accept: "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    })
  } catch {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      502,
      "Could not reach Facebook authentication servers"
    )
  }

  const payload = (await response.json().catch(() => null)) as {
    id?: unknown
    name?: unknown
    first_name?: unknown
    last_name?: unknown
    email?: unknown
    picture?: unknown
    error?: unknown
  } | null

  if (
    !response.ok ||
    !payload ||
    payload.error ||
    typeof payload.id !== "string" ||
    payload.id.trim().length === 0
  ) {
    throw new AppError(
      ERROR_CODES.OAUTH_FAILED,
      401,
      "Facebook profile could not be verified"
    )
  }

  return {
    id: payload.id.trim(),
    email: normalizeFacebookEmail(payload.email),
    name: deriveFacebookDisplayName({
      name: payload.name,
      firstName: payload.first_name,
      lastName: payload.last_name,
      email: payload.email,
    }),
    picture: extractFacebookPictureUrl(payload.picture),
  }
}
