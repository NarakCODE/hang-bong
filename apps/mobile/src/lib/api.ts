import Constants from 'expo-constants'

const LOOPBACK = /^(https?:\/\/)(localhost|127\.0\.0\.1)(?=[:/]|$)/

/**
 * On a real phone "localhost" is the phone itself, so during development swap it
 * for the address of the computer that serves the app.
 */
function reachableUrl(url: string): string {
  const devHost = Constants.expoConfig?.hostUri?.split(':')[0]
  if (!__DEV__ || !devHost || devHost === 'localhost' || devHost === '127.0.0.1') return url
  return url.replace(LOOPBACK, `$1${devHost}`)
}

export const API_URL = reachableUrl(
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/$/, '')

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  token?: string | null
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
}

/** Returns the whole JSON envelope; callers read `.data` (and `.meta` on lists). */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      signal: options.signal,
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : null),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : null),
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new ApiError(`Cannot reach the server at ${API_URL}. Check that the API is running.`, 0)
  }

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message ?? `Request failed (${response.status})`,
      response.status,
      payload?.error?.code
    )
  }
  return payload as T
}

/** Image source for a media URL. The token is only ever sent to our own API. */
export function mediaSource(url: string, token: string | null) {
  const uri = url.startsWith('/') ? `${API_URL}${url}` : reachableUrl(url)
  const ours = uri.startsWith(`${API_URL}/`)
  return { uri, headers: ours && token ? { Authorization: `Bearer ${token}` } : undefined }
}
