import { MESSENGER_SUBSCRIBED_FIELDS } from "./messenger-pure.js"

export class MetaGraphError extends Error {
  constructor(
    readonly httpStatus: number,
    readonly code: number | null,
    readonly subcode: number | null,
    message: string
  ) {
    super(message)
    this.name = "MetaGraphError"
  }
}

export type FetchLike = (
  input: string,
  init?: RequestInit
) => Promise<Response>

export type MetaPage = {
  id: string
  name: string
  category: string | null
  pictureUrl: string | null
  accessToken: string
}

export type MetaInstagramAccount = {
  id: string
  username: string | null
  name: string
  pictureUrl: string | null
  linkedPageId: string
  linkedPageName: string
  accessToken: string
}

export type MetaGraphConfig = {
  version: string
  appId: string
  appSecret: string
  fetchImpl?: FetchLike
  timeoutMs?: number
}

function graphUrl(config: MetaGraphConfig, path: string): string {
  return `https://graph.facebook.com/${config.version}/${path.replace(/^\/+/, "")}`
}

async function parseGraphResponse(response: Response): Promise<unknown> {
  const json = (await response.json().catch(() => null)) as {
    error?: { message?: unknown; code?: unknown; error_subcode?: unknown }
  } | null
  if (!response.ok || (json && json.error)) {
    const err = json?.error
    throw new MetaGraphError(
      response.status,
      typeof err?.code === "number" ? err.code : null,
      typeof err?.error_subcode === "number" ? err.error_subcode : null,
      // Never echo provider messages that may contain tokens/URLs.
      `Meta Graph request failed (${response.status}${
        typeof err?.code === "number" ? `/${err.code}` : ""
      })`
    )
  }
  return json
}

async function graphRequest(
  config: MetaGraphConfig,
  path: string,
  init: { method: "GET" | "POST" | "DELETE"; query?: Record<string, string>; form?: Record<string, string> }
): Promise<unknown> {
  const doFetch = config.fetchImpl ?? fetch
  const url = new URL(graphUrl(config, path))
  for (const [key, value] of Object.entries(init.query ?? {})) {
    url.searchParams.set(key, value)
  }
  let response: Response
  try {
    response = await doFetch(url.toString(), {
      method: init.method,
      headers: init.form
        ? { "content-type": "application/x-www-form-urlencoded" }
        : undefined,
      body: init.form ? new URLSearchParams(init.form).toString() : undefined,
      signal: AbortSignal.timeout(config.timeoutMs ?? 10_000),
      redirect: "error",
    })
  } catch {
    throw new MetaGraphError(0, null, null, "Meta Graph request failed (network)")
  }
  return parseGraphResponse(response)
}

export async function exchangeMetaCodeForUserToken(
  config: MetaGraphConfig,
  input: { code: string; redirectUri: string; codeVerifier?: string }
): Promise<string> {
  const short = (await graphRequest(config, "oauth/access_token", {
    method: "GET",
    query: {
      client_id: config.appId,
      client_secret: config.appSecret,
      redirect_uri: input.redirectUri,
      code: input.code,
      ...(input.codeVerifier ? { code_verifier: input.codeVerifier } : {}),
    },
  })) as { access_token?: unknown }
  if (typeof short.access_token !== "string" || !short.access_token) {
    throw new MetaGraphError(502, null, null, "Meta token exchange returned no token")
  }
  const long = (await graphRequest(config, "oauth/access_token", {
    method: "GET",
    query: {
      grant_type: "fb_exchange_token",
      client_id: config.appId,
      client_secret: config.appSecret,
      fb_exchange_token: short.access_token,
    },
  }).catch(() => null)) as { access_token?: unknown } | null
  return typeof long?.access_token === "string" && long.access_token
    ? long.access_token
    : short.access_token
}

export async function listMetaPages(
  config: MetaGraphConfig,
  userToken: string
): Promise<MetaPage[]> {
  const pages: MetaPage[] = []
  let after: string | null = null
  for (let i = 0; i < 5; i += 1) {
    const json = (await graphRequest(config, "me/accounts", {
      method: "GET",
      query: {
        fields: "id,name,category,access_token,picture{url}",
        limit: "50",
        access_token: userToken,
        ...(after ? { after } : {}),
      },
    })) as {
      data?: Array<Record<string, unknown>>
      paging?: { cursors?: { after?: string }; next?: string }
    }
    for (const row of json.data ?? []) {
      const id = typeof row.id === "string" ? row.id : null
      const name = typeof row.name === "string" ? row.name : null
      const accessToken =
        typeof row.access_token === "string" ? row.access_token : null
      if (!id || !name || !accessToken) continue
      const picture = row.picture as { data?: { url?: unknown } } | undefined
      pages.push({
        id,
        name,
        category: typeof row.category === "string" ? row.category : null,
        pictureUrl:
          typeof picture?.data?.url === "string" ? picture.data.url : null,
        accessToken,
      })
    }
    after = json.paging?.next ? (json.paging.cursors?.after ?? null) : null
    if (!after) break
  }
  return pages
}

export async function listMetaInstagramAccounts(
  config: MetaGraphConfig,
  userToken: string
): Promise<MetaInstagramAccount[]> {
  const accounts: MetaInstagramAccount[] = []
  const seen = new Set<string>()
  let after: string | null = null
  for (let i = 0; i < 5; i += 1) {
    const json = (await graphRequest(config, "me/accounts", {
      method: "GET",
      query: {
        fields:
          "id,name,access_token,instagram_business_account{id,username,name,profile_picture_url}",
        limit: "50",
        access_token: userToken,
        ...(after ? { after } : {}),
      },
    })) as {
      data?: Array<Record<string, unknown>>
      paging?: { cursors?: { after?: string }; next?: string }
    }
    for (const row of json.data ?? []) {
      const pageId = typeof row.id === "string" ? row.id : null
      const pageName = typeof row.name === "string" ? row.name : null
      const accessToken =
        typeof row.access_token === "string" ? row.access_token : null
      const ig = row.instagram_business_account as
        | {
            id?: unknown
            username?: unknown
            name?: unknown
            profile_picture_url?: unknown
          }
        | undefined
      const igId = typeof ig?.id === "string" ? ig.id : null
      if (!pageId || !pageName || !accessToken || !igId || seen.has(igId)) {
        continue
      }
      seen.add(igId)
      const rawUsername =
        typeof ig?.username === "string"
          ? ig.username.trim().replace(/^@+/, "") || null
          : null
      const igName =
        (typeof ig?.name === "string" && ig.name.trim()) ||
        (rawUsername ? `@${rawUsername}` : pageName)
      accounts.push({
        id: igId,
        username: rawUsername,
        name: igName,
        pictureUrl:
          typeof ig?.profile_picture_url === "string"
            ? ig.profile_picture_url
            : null,
        linkedPageId: pageId,
        linkedPageName: pageName,
        accessToken,
      })
    }
    after = json.paging?.next ? (json.paging.cursors?.after ?? null) : null
    if (!after) break
  }
  return accounts
}

export async function subscribeMetaPage(
  config: MetaGraphConfig,
  pageId: string,
  pageToken: string
): Promise<void> {
  await graphRequest(config, `${pageId}/subscribed_apps`, {
    method: "POST",
    form: {
      subscribed_fields: MESSENGER_SUBSCRIBED_FIELDS.join(","),
      access_token: pageToken,
    },
  })
}

export async function verifyMetaPageSubscription(
  config: MetaGraphConfig,
  pageId: string,
  pageToken: string
): Promise<boolean> {
  const json = (await graphRequest(config, `${pageId}/subscribed_apps`, {
    method: "GET",
    query: { access_token: pageToken },
  })) as { data?: Array<{ id?: unknown; subscribed_fields?: unknown }> }
  return (json.data ?? []).some((app) => {
    const fields = Array.isArray(app.subscribed_fields)
      ? app.subscribed_fields
      : []
    const idMatches = typeof app.id === "string" ? app.id === config.appId : true
    return idMatches && fields.includes("messages")
  })
}

export async function unsubscribeMetaPage(
  config: MetaGraphConfig,
  pageId: string,
  pageToken: string
): Promise<void> {
  await graphRequest(config, `${pageId}/subscribed_apps`, {
    method: "DELETE",
    form: { access_token: pageToken },
  })
}
