"use client"

import * as React from "react"

import { getBrowserQueryClient } from "@/lib/query/client"
import { resetImpersonationQueries } from "@/lib/query/invalidation"
import type { ImpersonationSession } from "@/lib/admin-types"

const STORAGE_KEY = "hb_admin_impersonation"

const listeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cachedSession: ImpersonationSession | null = null

function notify() {
  for (const listener of listeners) listener()
}

function readFromStorage(): ImpersonationSession | null {
  if (typeof window === "undefined") return null
  let raw: string | null
  try {
    raw = window.sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
  if (raw === cachedRaw) {
    if (cachedSession && cachedSession.expiresAtMs <= Date.now()) {
      return null
    }
    return cachedSession
  }
  cachedRaw = raw
  if (!raw) {
    cachedSession = null
    return null
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ImpersonationSession>
    if (
      typeof parsed.id === "string" &&
      typeof parsed.storeId === "string" &&
      typeof parsed.storeName === "string" &&
      typeof parsed.reason === "string" &&
      typeof parsed.startedBy === "string" &&
      typeof parsed.expiresAtMs === "number" &&
      parsed.expiresAtMs > Date.now()
    ) {
      cachedSession = {
        id: parsed.id,
        storeId: parsed.storeId,
        storeName: parsed.storeName,
        storeLogoUrl: parsed.storeLogoUrl ?? null,
        reason: parsed.reason,
        startedBy: parsed.startedBy,
        expiresAtMs: parsed.expiresAtMs,
      }
      return cachedSession
    }
  } catch {
    // Corrupted payload — treat as empty
  }
  cachedSession = null
  return null
}

export function setImpersonationSession(session: ImpersonationSession): void {
  const raw = JSON.stringify(session)
  cachedRaw = raw
  cachedSession = session
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, raw)
    } catch {
      // Ignore storage quota/privacy errors
    }
  }
  resetImpersonationQueries(getBrowserQueryClient())
  notify()
}

export function clearImpersonationSession(): void {
  cachedRaw = null
  cachedSession = null
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
  }
  resetImpersonationQueries(getBrowserQueryClient())
  notify()
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) callback()
  }
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage)
  }
  return () => {
    listeners.delete(callback)
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage)
    }
  }
}

function getServerSnapshot(): ImpersonationSession | null {
  return null
}

export function useImpersonationSession(): ImpersonationSession | null {
  return React.useSyncExternalStore(
    subscribe,
    readFromStorage,
    getServerSnapshot
  )
}
