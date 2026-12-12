export interface PersistenceDriver {
  getItem(key: string): Promise<string | null>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  clear(): Promise<void>
}

const DEFAULT_DB_NAME = "hangbong_query_cache"
const DEFAULT_STORE_NAME = "scopes"
const ALLOWED_KEY_PREFIXES = ["hb_qcache_", "hb_mqueue_", "hb_sync_"] as const

function isAllowedPersistenceKey(key: string): boolean {
  return ALLOWED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))
}

function isIndexedDbSupported(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window && Boolean(window.indexedDB)
}

function runIdbRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"))
  })
}

export function createIndexedDbDriver(
  dbName = DEFAULT_DB_NAME,
  storeName = DEFAULT_STORE_NAME
): PersistenceDriver {
  let dbPromise: Promise<IDBDatabase | null> | null = null

  const openDb = (): Promise<IDBDatabase | null> => {
    if (!isIndexedDbSupported()) return Promise.resolve(null)
    if (dbPromise) return dbPromise
    dbPromise = new Promise((resolve) => {
      try {
        const request = window.indexedDB.open(dbName, 1)
        request.onupgradeneeded = () => {
          const db = request.result
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName)
          }
        }
        request.onsuccess = () => {
          const db = request.result
          db.onversionchange = () => {
            db.close()
            dbPromise = null
          }
          resolve(db)
        }
        request.onerror = () => {
          dbPromise = null
          resolve(null)
        }
        request.onblocked = () => {
          dbPromise = null
          resolve(null)
        }
      } catch {
        dbPromise = null
        resolve(null)
      }
    })
    return dbPromise
  }

  return {
    async getItem(key) {
      if (!isAllowedPersistenceKey(key)) return null
      const db = await openDb()
      if (!db) return null
      try {
        const tx = db.transaction(storeName, "readonly")
        const value = await runIdbRequest(tx.objectStore(storeName).get(key))
        return typeof value === "string" ? value : null
      } catch {
        return null
      }
    },

    async setItem(key, value) {
      if (!isAllowedPersistenceKey(key)) return
      const db = await openDb()
      if (!db) return
      try {
        const tx = db.transaction(storeName, "readwrite")
        await runIdbRequest(tx.objectStore(storeName).put(value, key))
      } catch {
        // Fallback silently to memory cache on QuotaExceededError or private-mode locks.
      }
    },

    async removeItem(key) {
      const db = await openDb()
      if (!db) return
      try {
        const tx = db.transaction(storeName, "readwrite")
        await runIdbRequest(tx.objectStore(storeName).delete(key))
      } catch {
        // Ignore cleanup errors when storage is unavailable or evicted.
      }
    },

    async clear() {
      const db = await openDb()
      if (!db) return
      try {
        const tx = db.transaction(storeName, "readwrite")
        await runIdbRequest(tx.objectStore(storeName).clear())
      } catch {
        // Ignore clear errors when storage is unavailable or evicted.
      }
    },
  }
}

export function createMemoryPersistenceDriver(): PersistenceDriver {
  const map = new Map<string, string>()
  return {
    async getItem(key) {
      return map.get(key) ?? null
    },
    async setItem(key, value) {
      map.set(key, value)
    },
    async removeItem(key) {
      map.delete(key)
    },
    async clear() {
      map.clear()
    },
  }
}

export const defaultPersistenceDriver: PersistenceDriver = createIndexedDbDriver()
