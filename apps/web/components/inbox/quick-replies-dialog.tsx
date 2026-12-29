"use client"

import * as React from "react"
import type { InboxQuickReply } from "@hangbong/contracts"
import {
  RiAddLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiPencilLine,
} from "@remixicon/react"

import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { toast } from "@/lib/toast"
import { runServerAction } from "@/hooks"
import {
  createQuickReply,
  deleteQuickReply,
  updateQuickReply,
} from "@/lib/api/inbox"
import type { Locale } from "@/lib/hangbong-types"
import {
  isReservedSlashShortcut,
  normalizeSlashShortcut,
} from "@/lib/inbox-slash-commands"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"
import { ButtonNextLink } from "@/components/ui/links"

interface QuickRepliesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  locale: Locale
  canManage: boolean
  quickReplies: InboxQuickReply[]
  onQuickRepliesChange: (next: InboxQuickReply[]) => void
  impersonationSessionId?: string
}

export function QuickRepliesDialog({
  open,
  onOpenChange,
  storeId,
  locale,
  canManage,
  quickReplies,
  onQuickRepliesChange,
  impersonationSessionId,
}: QuickRepliesDialogProps) {
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [formOpen, setFormOpen] = React.useState(false)
  const [shortcut, setShortcut] = React.useState("")
  const [title, setTitle] = React.useState("")
  const [bodyEn, setBodyEn] = React.useState("")
  const [bodyKm, setBodyKm] = React.useState("")
  const [saving, setSaving] = React.useState(false)
  const savingRef = React.useRef(false)

  const [deleteTarget, setDeleteTarget] =
    React.useState<InboxQuickReply | null>(null)
  const [deleting, setDeleting] = React.useState(false)
  const deletingRef = React.useRef(false)

  const resetForm = React.useCallback(() => {
    setEditingId(null)
    setShortcut("")
    setTitle("")
    setBodyEn("")
    setBodyKm("")
    setFormOpen(false)
  }, [])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetForm()
      setDeleteTarget(null)
    }
    onOpenChange(nextOpen)
  }

  const startCreate = () => {
    setEditingId(null)
    setShortcut("")
    setTitle("")
    setBodyEn("")
    setBodyKm("")
    setFormOpen(true)
  }

  const startEdit = (item: InboxQuickReply) => {
    setEditingId(item.id)
    setShortcut(item.shortcut)
    setTitle(item.title)
    setBodyEn(item.bodyEn)
    setBodyKm(item.bodyKm)
    setFormOpen(true)
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (savingRef.current || !canManage) return

    const cleanShortcut = normalizeSlashShortcut(shortcut)
    const cleanTitle = title.trim()
    const cleanBodyEn = bodyEn.trim()
    const cleanBodyKm = bodyKm.trim()

    if (!cleanShortcut || !cleanTitle || (!cleanBodyEn && !cleanBodyKm)) {
      toast.warning(
        "Shortcut, title, and at least one message body are required"
      )
      return
    }

    if (isReservedSlashShortcut(cleanShortcut)) {
      toast.warning(
        `/${cleanShortcut} is reserved for a built-in inbox command`,
        {
          description:
            "Choose a different shortcut (reserved: /khqr, /item, /order, /km, /en).",
        }
      )
      return
    }

    savingRef.current = true
    setSaving(true)
    try {
      if (editingId) {
        const res = await runServerAction(() =>
          updateQuickReply(
            storeId,
            editingId,
            {
              shortcut: cleanShortcut,
              title: cleanTitle,
              bodyEn: cleanBodyEn,
              bodyKm: cleanBodyKm,
            },
            impersonationSessionId
          )
        )
        if (!res.ok) {
          toast.warning(res.message)
          return
        }
        onQuickRepliesChange(
          quickReplies.map((item) => (item.id === editingId ? res.data : item))
        )
        toast.success(`Updated /${res.data.shortcut}`)
        resetForm()
        return
      }

      const res = await runServerAction(() =>
        createQuickReply(
          storeId,
          {
            shortcut: cleanShortcut,
            title: cleanTitle,
            bodyEn: cleanBodyEn,
            bodyKm: cleanBodyKm,
          },
          impersonationSessionId
        )
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      onQuickRepliesChange(
        [...quickReplies, res.data].sort((a, b) =>
          a.shortcut.localeCompare(b.shortcut)
        )
      )
      toast.success(`Added /${res.data.shortcut}`)
      resetForm()
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deletingRef.current) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const targetId = deleteTarget.id
      const res = await runServerAction(() =>
        deleteQuickReply(storeId, targetId, impersonationSessionId)
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      onQuickRepliesChange(quickReplies.filter((item) => item.id !== targetId))
      if (editingId === targetId) resetForm()
      toast.success(`Deleted /${deleteTarget.shortcut}`)
      setDeleteTarget(null)
    } finally {
      deletingRef.current = false
      setDeleting(false)
    }
  }

  const normalizedShortcutInput = normalizeSlashShortcut(shortcut)
  const isReservedShortcutInput = isReservedSlashShortcut(
    normalizedShortcutInput
  )

  return (
    <>
      <Modal isOpen={open} onOpenChange={handleOpenChange} size="lg">
        <ModalHeader
          title={locale === "km" ? "ចម្លើយរហ័ស" : "Quick replies"}
          description="Type / in the message composer to insert saved Khmer or English replies."
        />

        <ModalBody className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto overscroll-contain">
          {formOpen && canManage ? (
            <form
              id="quick-reply-form"
              onSubmit={handleSave}
              className="flex flex-col gap-3 rounded-lg bg-background-secondary-default p-4"
            >
              <div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
                <Input
                  label="Shortcut"
                  placeholder="delivery"
                  value={shortcut}
                  errorMessage={
                    isReservedShortcutInput
                      ? `/${normalizedShortcutInput} is reserved for a built-in command (/khqr, /item, /order, /km, /en).`
                      : undefined
                  }
                  hint="Lowercase letters, numbers, - or _. Reserved: khqr, item, order, km, en"
                  onChange={(value) => setShortcut(value)}
                  isInvalid={isReservedShortcutInput}
                  validationBehavior="aria"
                />
                <Input
                  label="Title"
                  placeholder="Phnom Penh delivery fee"
                  value={title}
                  onChange={(value) => setTitle(value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-body-medium text-text-primary">
                  Message
                </span>
                <div className="flex flex-col gap-2.5">
                  <Textarea
                    label={
                      <span className="text-body-2-medium leading-5 text-text-secondary">
                        English
                      </span>
                    }
                    placeholder="Delivery inside Phnom Penh takes 1 to 2 hours."
                    value={bodyEn}
                    rows={2}
                    onChange={(value) => setBodyEn(value)}
                  />
                  <Textarea
                    label={
                      <span className="text-body-2-medium leading-5 text-text-secondary">
                        Khmer
                      </span>
                    }
                    placeholder="ការដឹកជញ្ជូននៅភ្នំពេញប្រើពេល ១ ទៅ ២ ម៉ោង។"
                    value={bodyKm}
                    rows={2}
                    onChange={(value) => setBodyKm(value)}
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  variant="secondary"
                  size="small"
                  type="button"
                  disabled={saving}
                  onClick={resetForm}
                >
                  Cancel
                </Button>
                <LoadingButton
                  size="small"
                  leadingIcon={RiCheckLine}
                  isLoading={saving}
                  type="submit"
                >
                  {editingId ? "Save reply" : "Create reply"}
                </LoadingButton>
              </div>
            </form>
          ) : null}

          {!formOpen && canManage ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-body-regular text-text-secondary tabular-nums">
                {quickReplies.length} saved
              </span>
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiAddLine}
                type="button"
                onClick={startCreate}
              >
                New quick reply
              </Button>
            </div>
          ) : null}

          {quickReplies.length > 0 ? (
            <div
              role="separator"
              className="h-px w-full shrink-0 bg-separator-border"
            />
          ) : null}

          {quickReplies.length === 0 ? (
            <EmptyState
              figure="no-prompts"
              size="section"
              title="No quick replies yet"
              description="Save common delivery, payment, and stock answers to reply faster."
            />
          ) : (
            <div className="flex flex-col divide-y divide-separator-border">
              {quickReplies.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-body-medium text-accent-600">
                        /{item.shortcut}
                      </span>
                      <span className="truncate text-body-medium text-text-primary">
                        {item.title}
                      </span>
                    </div>
                    {item.bodyEn ? (
                      <p className="text-body-2-regular text-text-secondary">
                        {item.bodyEn}
                      </p>
                    ) : null}
                    {item.bodyKm ? (
                      <p className="text-body-2-regular leading-relaxed text-text-tertiary">
                        {item.bodyKm}
                      </p>
                    ) : null}
                  </div>
                  {canManage ? (
                    <div className="flex shrink-0 items-center gap-1">
                      <IconButton
                        icon={RiPencilLine}
                        type="button"
                        aria-label={`Edit /${item.shortcut}`}
                        onClick={() => startEdit(item)}
                      />
                      <IconButton
                        icon={RiDeleteBinLine}
                        type="button"
                        aria-label={`Delete /${item.shortcut}`}
                        onClick={() => setDeleteTarget(item)}
                      />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </ModalBody>

        <ModalFooter className="flex flex-wrap items-center justify-between gap-2">
          <ButtonNextLink
            variant="ghost"
            href="/dashboard/automation?tab=quick-replies"
            onClick={() => onOpenChange(false)}
          >
            {locale === "km"
              ? "គ្រប់គ្រងក្នុងស្វ័យប្រវត្តិកម្ម"
              : "Manage in Automation"}
          </ButtonNextLink>
          <Button
            variant="secondary"
            type="button"
            onClick={() => onOpenChange(false)}
          >
            {locale === "km" ? "រួចរាល់" : "Done"}
          </Button>
        </ModalFooter>
      </Modal>

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deleting) setDeleteTarget(null)
        }}
        title={
          deleteTarget
            ? `Delete /${deleteTarget.shortcut}?`
            : "Delete quick reply?"
        }
        description="This removes the saved quick reply from this store."
        confirmLabel="Delete"
        isLoading={deleting}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  )
}
