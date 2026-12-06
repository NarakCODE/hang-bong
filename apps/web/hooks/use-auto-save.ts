"use client"

import * as React from "react"

export function useSerializedAutoSave(delayMs = 550) {
  const timerRef = React.useRef<number | null>(null)
  const inFlightRef = React.useRef(false)
  const queuedWorkRef = React.useRef<(() => Promise<void>) | null>(null)
  const pendingTimerWorkRef = React.useRef<(() => Promise<void>) | null>(null)

  const clearTimer = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    pendingTimerWorkRef.current = null
  }, [])

  const runSerialized = React.useCallback(async (work: () => Promise<void>) => {
    if (inFlightRef.current) {
      queuedWorkRef.current = work
      return
    }
    inFlightRef.current = true
    let next: (() => Promise<void>) | null = work
    try {
      while (next) {
        queuedWorkRef.current = null
        await next()
        next = queuedWorkRef.current
      }
    } finally {
      inFlightRef.current = false
    }
  }, [])

  const flush = React.useCallback(
    (work?: () => Promise<void>) => {
      const pendingWork = work ?? pendingTimerWorkRef.current
      clearTimer()
      if (pendingWork) {
        void runSerialized(pendingWork)
      }
    },
    [clearTimer, runSerialized]
  )

  const schedule = React.useCallback(
    (work: () => Promise<void>, customDelayMs = delayMs) => {
      clearTimer()
      pendingTimerWorkRef.current = work
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null
        pendingTimerWorkRef.current = null
        void runSerialized(work)
      }, customDelayMs)
    },
    [clearTimer, delayMs, runSerialized]
  )

  React.useEffect(() => {
    return () => {
      const pendingWork = pendingTimerWorkRef.current
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
        timerRef.current = null
      }
      pendingTimerWorkRef.current = null
      if (pendingWork) {
        void runSerialized(pendingWork)
      }
    }
  }, [runSerialized])

  return React.useMemo(
    () => ({ schedule, flush, clearTimer }),
    [clearTimer, flush, schedule]
  )
}
