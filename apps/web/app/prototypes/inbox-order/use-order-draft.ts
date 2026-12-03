"use client"

import { useState } from "react"

import {
  INITIAL_MESSAGES,
  addableFromQuery,
  applyAdd,
  applyDistrict,
  applyPrice,
  applyProvince,
  applyQty,
  applyRemove,
  buildPaymentMessage,
  buildSummary,
  catalogById,
  centsToMoneyInput,
  initialDraft,
  parseDollarsLoose,
  pushOutbound,
  sanitizeMoney,
  sendBlocker,
  type AddressMode,
  type ChatMessage,
  type Draft,
  type Fulfillment,
  type OrderStatus,
  type PaymentMethod,
  type ReactionId,
} from "./order-model"

export function useOrderDraft() {
  const [draft, setDraft] = useState<Draft>(initialDraft)
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    INITIAL_MESSAGES.map((message) => ({ ...message }))
  )
  const [text, setText] = useState("")
  const [search, setSearch] = useState("")
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({
    "latte-reg": "2.50",
  })
  const [notice, setNotice] = useState<string | null>(null)
  const [replyingTo, setReplyingTo] = useState<string | null>(null)

  const edit = (partial: Partial<Draft>) => {
    setDraft((prev) => ({ ...prev, ...partial }))
    setNotice(null)
  }

  const sendText = () => {
    const body = text.trim()
    if (!body) return
    const replyTo = replyingTo ?? undefined
    setMessages((prev) => pushOutbound(prev, body, replyTo))
    setText("")
    setReplyingTo(null)
  }

  const toggleReaction = (id: string, reaction: ReactionId) => {
    setMessages((prev) =>
      prev.map((message) => {
        if (message.id !== id) return message
        const current = message.reactions ?? []
        const reactions = current.includes(reaction)
          ? current.filter((item) => item !== reaction)
          : [...current, reaction]
        return { ...message, reactions }
      })
    )
  }

  const postSummary = () => {
    if (sendBlocker(draft)) return
    setMessages((prev) => pushOutbound(prev, buildSummary(draft)))
  }

  const postPayment = () => {
    if (sendBlocker(draft)) return
    setMessages((prev) => pushOutbound(prev, buildPaymentMessage(draft)))
  }

  const addVariant = (id: string) => {
    const result = applyAdd(draft, id)
    setDraft(result.draft)
    setNotice(result.notice)
    if (result.notice) return
    const item = catalogById(id)
    const existed = draft.lines.some((line) => line.variantId === id)
    if (item && !existed) {
      setPriceInputs((prev) => ({
        ...prev,
        [id]: centsToMoneyInput(item.price),
      }))
    }
    setSearch("")
  }

  const addFromSearch = () => {
    const hit = addableFromQuery(search)
    if (!hit) {
      setNotice("Out of stock")
      return
    }
    addVariant(hit.id)
  }

  const setQty = (key: string, raw: string) => {
    if (raw.trim() === "") return
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return
    const result = applyQty(draft, key, parsed)
    setDraft(result.draft)
    setNotice(result.notice)
  }

  const setPrice = (key: string, raw: string) => {
    const cleaned = sanitizeMoney(raw)
    setPriceInputs((prev) => ({ ...prev, [key]: cleaned }))
    const cents = parseDollarsLoose(cleaned)
    if (cents === null) return
    setDraft((prev) => applyPrice(prev, key, cents))
    setNotice(null)
  }

  const commitPrice = (key: string) => {
    const line = draft.lines.find((item) => item.key === key)
    if (!line) return
    setPriceInputs((prev) => ({
      ...prev,
      [key]: centsToMoneyInput(line.unitPrice),
    }))
  }

  const removeLine = (key: string) => {
    setDraft((prev) => applyRemove(prev, key))
    setPriceInputs((prev) => {
      const next = { ...prev }
      delete next[key]
      return next
    })
    setNotice(null)
  }

  const setDeliveryFee = (raw: string) => {
    edit({ deliveryFee: sanitizeMoney(raw) })
  }

  const commitDeliveryFee = () => {
    const cents = parseDollarsLoose(draft.deliveryFee) ?? 0
    setDraft((prev) => ({ ...prev, deliveryFee: centsToMoneyInput(cents) }))
  }

  const setDiscount = (raw: string) => {
    edit({ discount: sanitizeMoney(raw) })
  }

  const commitDiscount = () => {
    const cents = parseDollarsLoose(draft.discount)
    setDraft((prev) => ({
      ...prev,
      discount:
        cents === null || cents === 0 ? "" : centsToMoneyInput(cents),
    }))
  }

  return {
    draft,
    messages,
    text,
    setText,
    search,
    setSearch,
    priceInputs,
    notice,
    replyingTo,
    setReplyingTo,
    replyingMessage: messages.find((message) => message.id === replyingTo) ?? null,
    toggleReaction,
    sendText,
    postSummary,
    postPayment,
    addVariant,
    addFromSearch,
    setQty,
    setPrice,
    commitPrice,
    removeLine,
    setName: (name: string) => edit({ name }),
    setPhone: (phone: string) => edit({ phone }),
    setAddressMode: (addressMode: AddressMode) => edit({ addressMode }),
    setProvince: (province: string) => {
      setDraft((prev) => applyProvince(prev, province))
      setNotice(null)
    },
    setDistrict: (district: string) => {
      setDraft((prev) => applyDistrict(prev, district))
      setNotice(null)
    },
    setCommune: (commune: string) => edit({ commune }),
    setStreet: (street: string) => edit({ street }),
    setFulfillment: (fulfillment: Fulfillment) => edit({ fulfillment }),
    setFreeShipping: (freeShipping: boolean) => edit({ freeShipping }),
    setDeliveryFee,
    commitDeliveryFee,
    setDiscount,
    commitDiscount,
    setPayment: (payment: PaymentMethod) => edit({ payment }),
    setNote: (note: string) => edit({ note }),
    setStatus: (status: OrderStatus) => edit({ status }),
  }
}

export type OrderDraftController = ReturnType<typeof useOrderDraft>
