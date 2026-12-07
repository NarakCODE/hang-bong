type CookieOptions = {
  httpOnly?: boolean
  sameSite?: "lax" | "strict" | "none"
  secure?: boolean
  path?: string
  maxAge?: number
}

type StoredCookie = {
  value: string
  options?: CookieOptions
}

const cookieStore = new Map<string, StoredCookie>()
const deletedCookieLog: Array<{ name: string; path: string }> = []

export function __resetCookies() {
  cookieStore.clear()
  deletedCookieLog.length = 0
}

export function __seedCookie(
  name: string,
  value: string,
  options?: CookieOptions
) {
  cookieStore.set(name, { value, options })
}

export function __getCookie(name: string): StoredCookie | undefined {
  return cookieStore.get(name)
}

export function __getDeletedCookies(): ReadonlyArray<{
  name: string
  path: string
}> {
  return deletedCookieLog
}

export async function cookies() {
  return {
    get(name: string) {
      const entry = cookieStore.get(name)
      return entry ? { name, value: entry.value } : undefined
    },
    set(name: string, value: string, options?: CookieOptions) {
      cookieStore.set(name, { value, options })
    },
    delete(nameOrOpts: string | { name: string; path?: string }) {
      const name =
        typeof nameOrOpts === "string" ? nameOrOpts : nameOrOpts.name
      const path =
        typeof nameOrOpts === "string" ? "/" : (nameOrOpts.path ?? "/")
      deletedCookieLog.push({ name, path })
      const entry = cookieStore.get(name)
      if (entry && (entry.options?.path ?? "/") === path) {
        cookieStore.delete(name)
      }
    },
  }
}

const headerStore = new Map<string, string>()

export function __resetHeaders() {
  headerStore.clear()
}

export function __seedHeader(name: string, value: string) {
  headerStore.set(name.toLowerCase(), value)
}

export async function headers() {
  const result = new Headers()
  for (const [k, v] of headerStore.entries()) {
    result.set(k, v)
  }
  return result
}
