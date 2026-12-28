"use client"

import * as React from "react"
import type {
  SaveCaptionDraftBody,
  StoreCaptionDraftDto,
} from "@hangbong/contracts"

import { useDraftActions, type DraftProduct } from "@/hooks"

const SAVE_DELAY_MS = 800

export type DraftStatus = "idle" | "saving" | "saved" | "failed"

const keyOf = (draft: SaveCaptionDraftBody, productId: string | undefined) =>
  JSON.stringify([
    productId ?? "",
    draft.caption,
    draft.goal,
    draft.language,
    draft.tone,
    draft.note,
  ])

/**
 * Keeps a post as a draft a moment after the seller stops typing. A product
 * has one draft, so the draft moves along when the product changes.
 */
export function useDraftAutosave({
  storeId,
  draft,
  product,
  drafts,
  initialDraftProductId,
  isReady,
  impersonationSessionId,
}: {
  storeId: string
  draft: SaveCaptionDraftBody
  product: DraftProduct | null
  /** Every draft of the shop. */
  drafts: readonly StoreCaptionDraftDto[]
  /** The product whose draft was opened. Empty for a new post. */
  initialDraftProductId: string
  /** False while there is nothing that can be kept. */
  isReady: boolean
  impersonationSessionId?: string
}) {
  const { save, remove } = useDraftActions(storeId, impersonationSessionId)
  const key = keyOf(draft, product?.id)
  // What the page opened with counts as saved: only changes are.
  const [savedKey, setSavedKey] = React.useState(key)
  const [failedKey, setFailedKey] = React.useState<string | null>(null)
  /** The product whose draft this page may write over. */
  const [ownProductId, setOwnProductId] = React.useState(initialDraftProductId)

  // Another draft of this product is only replaced when the seller says so.
  const otherDraft =
    product && product.id !== ownProductId
      ? (drafts.find((item) => item.productId === product.id) ?? null)
      : null
  const canSave = isReady && product !== null && otherDraft === null

  const ownRef = React.useRef(initialDraftProductId)
  const isDoneRef = React.useRef(false)
  const queueRef = React.useRef<Promise<void>>(Promise.resolve())
  const latest = React.useRef({ draft, product, key, savedKey, canSave })
  const actions = React.useRef({ save: save.mutate, remove: remove.mutate })
  React.useEffect(() => {
    latest.current = { draft, product, key, savedKey, canSave }
    actions.current = { save: save.mutate, remove: remove.mutate }
  })

  /** One at a time, so an older text never lands on a newer one. */
  const saveNow = React.useCallback((): Promise<void> => {
    const { draft: values, product: target, key: savingKey } = latest.current
    if (!target) return queueRef.current
    queueRef.current = queueRef.current.then(async () => {
      if (isDoneRef.current) return
      const result = await actions.current.save({ ...values, product: target })
      if (!result.ok) {
        setFailedKey(savingKey)
        return
      }
      const before = ownRef.current
      ownRef.current = target.id
      setOwnProductId(target.id)
      setSavedKey(savingKey)
      setFailedKey(null)
      if (before && before !== target.id) {
        await actions.current.remove({ productId: before })
      }
    })
    return queueRef.current
  }, [])

  const isChanged = key !== savedKey
  React.useEffect(() => {
    if (!canSave || !isChanged) return
    const timer = window.setTimeout(() => void saveNow(), SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [canSave, isChanged, key, saveNow])

  // Leaving within that moment must not lose the last words.
  React.useEffect(() => {
    const flush = () => {
      const now = latest.current
      if (now.canSave && now.key !== now.savedKey && !isDoneRef.current) {
        void saveNow()
      }
    }
    const onHide = () => {
      if (document.visibilityState === "hidden") flush()
    }
    document.addEventListener("visibilitychange", onHide)
    return () => {
      document.removeEventListener("visibilitychange", onHide)
      flush()
    }
  }, [saveNow])

  const status: DraftStatus = !isChanged
    ? ownProductId && ownProductId === product?.id
      ? "saved"
      : "idle"
    : !canSave
      ? "idle"
      : failedKey === key
        ? "failed"
        : "saving"
  // Replacing another draft can fail too, and must not look like nothing.
  const hasFailed = failedKey === key

  return {
    status,
    isChanged,
    canSave,
    hasFailed,
    otherDraft,
    ownProductId,
    saveNow,
    /** Takes over a draft that was opened here: it is saved as it is. */
    adopt: (opened: SaveCaptionDraftBody, productId: string) => {
      ownRef.current = productId
      setOwnProductId(productId)
      setSavedKey(keyOf(opened, productId))
    },
    /** The post is out or planned, so its draft goes away. */
    finish: async () => {
      isDoneRef.current = true
      await queueRef.current
      if (ownRef.current) {
        await actions.current.remove({ productId: ownRef.current })
      }
    },
  }
}
