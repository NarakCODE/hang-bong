import {
  createEmptyCommerceSession,
  formatCommerceSessionKey,
  sanitizeCommerceSession,
  type ChannelProvider,
  type CommerceSessionState,
} from "@hangbong/contracts"

export const COMMERCE_SESSION_TTL_SECONDS = 86_400
const MAX_CAS_RETRIES = 6

export interface CommerceSessionDriver {
  read(key: string): Promise<CommerceSessionState | null>
  mutateCas(
    key: string,
    ttlSeconds: number,
    updater: (current: CommerceSessionState) => CommerceSessionState | null
  ): Promise<{
    state: CommerceSessionState
    mutated: boolean
    conflict: boolean
  }>
}

export function createMemoryCommerceSessionDriver(): CommerceSessionDriver {
  const store = new Map<string, string>()

  return {
    async read(key) {
      const raw = store.get(key)
      if (!raw) return null
      try {
        return sanitizeCommerceSession(JSON.parse(raw))
      } catch {
        return null
      }
    },

    async mutateCas(key, _ttlSeconds, updater) {
      const raw = store.get(key)
      const current = raw
        ? sanitizeCommerceSession(JSON.parse(raw))
        : createEmptyCommerceSession()
      const next = updater(current)
      if (!next) {
        return { state: current, mutated: false, conflict: false }
      }
      store.set(key, JSON.stringify(next))
      return { state: next, mutated: true, conflict: false }
    },
  }
}

export type RedisLikeForCas = {
  get(key: string): Promise<string | null>
  watch(...keys: string[]): Promise<unknown>
  unwatch(): Promise<unknown>
  multi(): {
    set(key: string, value: string, exMode: "EX", ttl: number): unknown
    exec(): Promise<Array<[Error | null, unknown]> | null>
  }
}

export function createRedisCommerceSessionDriver(
  redis: RedisLikeForCas
): CommerceSessionDriver {
  return {
    async read(key) {
      const raw = await redis.get(key)
      if (!raw) return null
      try {
        return sanitizeCommerceSession(JSON.parse(raw))
      } catch {
        return createEmptyCommerceSession()
      }
    },

    async mutateCas(key, ttlSeconds, updater) {
      for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt += 1) {
        await redis.watch(key)
        const raw = await redis.get(key)
        let current = createEmptyCommerceSession()
        if (raw) {
          try {
            current = sanitizeCommerceSession(JSON.parse(raw))
          } catch {
            current = createEmptyCommerceSession()
          }
        }
        const next = updater(current)
        if (!next) {
          await redis.unwatch().catch(() => {})
          return { state: current, mutated: false, conflict: false }
        }
        const tx = redis.multi()
        tx.set(key, JSON.stringify(next), "EX", ttlSeconds)
        const execResult = await tx.exec()
        if (execResult !== null) {
          return { state: next, mutated: true, conflict: false }
        }
      }
      const latest = await this.read(key)
      return {
        state: latest ?? createEmptyCommerceSession(),
        mutated: false,
        conflict: true,
      }
    },
  }
}

export function sessionKeyForScope(input: {
  storeId: string
  provider: ChannelProvider
  externalThreadId: string
}): string {
  return formatCommerceSessionKey(input)
}
