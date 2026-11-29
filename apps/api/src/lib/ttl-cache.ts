export class TtlCache<V> {
  private readonly store = new Map<string, { value: V; expiresAt: number }>()
  private readonly maxEntries: number
  private readonly defaultTtlMs: number

  constructor(options: { maxEntries: number; ttlMs: number }) {
    this.maxEntries = Math.max(1, options.maxEntries)
    this.defaultTtlMs = Math.max(1, options.ttlMs)
  }

  get(key: string, now = Date.now()): V | undefined {
    const entry = this.store.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= now) {
      this.store.delete(key)
      return undefined
    }
    return entry.value
  }

  set(key: string, value: V, ttlMs = this.defaultTtlMs, now = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key)
    } else if (this.store.size >= this.maxEntries) {
      const oldest = this.store.keys().next().value
      if (oldest !== undefined) this.store.delete(oldest)
    }
    this.store.set(key, { value, expiresAt: now + ttlMs })
  }

  delete(key: string): boolean {
    return this.store.delete(key)
  }

  deleteByPrefix(prefix: string): number {
    let removed = 0
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key)
        removed += 1
      }
    }
    return removed
  }

  clear(): void {
    this.store.clear()
  }

  get size(): number {
    return this.store.size
  }
}
