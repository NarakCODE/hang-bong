"use client"

import * as React from "react"
import type { InboxQuickReply } from "@hangbong/contracts"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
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
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { EditIcon, Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";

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
      toast.warning({
        heading: "Shortcut, title, and at least one message body are required",
      })
      return
    }

    if (isReservedSlashShortcut(cleanShortcut)) {
      toast.warning({
        heading: `/${cleanShortcut} is reserved for a built-in inbox command`,
        description:
          "Choose a different shortcut (reserved: /khqr, /item, /order, /km, /en).",
      })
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
          toast.warning({ heading: res.message })
          return
        }
        onQuickRepliesChange(
          quickReplies.map((item) => (item.id === editingId ? res.data : item))
        )
        toast.success({ heading: `Updated /${res.data.shortcut}` })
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
        toast.warning({ heading: res.message })
        return
      }
      onQuickRepliesChange(
        [...quickReplies, res.data].sort((a, b) =>
          a.shortcut.localeCompare(b.shortcut)
        )
      )
      toast.success({ heading: `Added /${res.data.shortcut}` })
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
        toast.warning({ heading: res.message })
        return
      }
      onQuickRepliesChange(
        quickReplies.filter((item) => item.id !== targetId)
      )
      if (editingId === targetId) resetForm()
      toast.success({ heading: `Deleted /${deleteTarget.shortcut}` })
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
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <DialogHeader divider>
            <div className="flex items-start justify-between gap-3">
              <DialogTitle
                className={locale === "km" ? "leading-relaxed" : undefined}
              >
                {locale === "km" ? "ចម្លើយរហ័ស" : "Quick replies"}
              </DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Type / in the message composer to insert saved Khmer or English
              replies.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto">
            {formOpen && canManage ? (
              <form
                id="quick-reply-form"
                onSubmit={handleSave}
                className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4"
              >
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  <Input
                    label="Shortcut"
                    placeholder="delivery"
                    value={shortcut}
                    onChange={(event) => setShortcut(event.target.value)}
                    error={isReservedShortcutInput}
                    errorMessage={
                      isReservedShortcutInput
                        ? `/${normalizedShortcutInput} is reserved for a built-in command (/khqr, /item, /order, /km, /en).`
                        : undefined
                    }
                    hint="Lowercase letters, numbers, - or _. Reserved: khqr, item, order, km, en"
                    reserveFeedbackSpace
                  />
                  <Input
                    label="Title"
                    placeholder="Phnom Penh delivery fee"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    reserveFeedbackSpace
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Message
                  </span>
                  <div className="flex flex-col gap-2.5">
                    <Textarea
                      label={
                        <span className="text-body-mini-medium text-text-secondary">
                          English
                        </span>
                      }
                      placeholder="Delivery inside Phnom Penh takes 1 to 2 hours."
                      value={bodyEn}
                      onChange={(event) => setBodyEn(event.target.value)}
                      rows={2}
                    />
                    <Textarea
                      label={
                        <span className="text-body-mini-medium text-text-secondary">
                          Khmer
                        </span>
                      }
                      placeholder="ការដឹកជញ្ជូននៅភ្នំពេញប្រើពេល ១ ទៅ ២ ម៉ោង។"
                      value={bodyKm}
                      onChange={(event) => setBodyKm(event.target.value)}
                      rows={2}
                      contentClassName="leading-relaxed"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    disabled={saving}
                    onClick={resetForm}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    mode="primary"
                    size="small"
                    iconStart="check"
                    loading={{ isLoading: saving }}
                  >
                    {editingId ? "Save reply" : "Create reply"}
                  </Button>
                </div>
              </form>
            ) : null}

            {!formOpen && canManage ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-regular text-text-secondary tabular-nums">
                  {quickReplies.length} saved
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                  onClick={startCreate}
                >
                  New quick reply
                </Button>
              </div>
            ) : null}

            {quickReplies.length > 0 ? <Separator /> : null}

            {quickReplies.length === 0 ? (
              <EmptyState
                size="section"
                icon="message-square"
                title="No quick replies yet"
                description="Save common delivery, payment, and stock answers to reply faster."
              />
            ) : (
              <div className="flex flex-col divide-y divide-border-gray">
                {quickReplies.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-body-small-medium text-blue-emphasis">
                          /{item.shortcut}
                        </span>
                        <span className="truncate text-body-small-medium text-text-primary">
                          {item.title}
                        </span>
                      </div>
                      {item.bodyEn ? (
                        <p className="text-body-mini-regular text-text-secondary">
                          {item.bodyEn}
                        </p>
                      ) : null}
                      {item.bodyKm ? (
                        <p className="text-body-mini-regular leading-relaxed text-text-tertiary">
                          {item.bodyKm}
                        </p>
                      ) : null}
                    </div>
                    {canManage ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          aria-label={`Edit /${item.shortcut}`}
                          onClick={() => startEdit(item)}
                        >
                          <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          mode="ghost"
                          size="icon-sm"
                          aria-label={`Delete /${item.shortcut}`}
                          onClick={() => setDeleteTarget(item)}
                        >
                          <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className={cn("size-3.5 text-red-emphasis")} />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </DialogBody>

          <DialogFooter divider>
            <Button
              type="button"
              mode="secondary"
              onClick={() => onOpenChange(false)}
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deleting) setDeleteTarget(null)
        }}
        variant="destructive"
        overlayZIndex="drawer"
        title={
          deleteTarget
            ? `Delete /${deleteTarget.shortcut}?`
            : "Delete quick reply?"
        }
        description="This removes the saved quick reply from this store."
        confirmText="Delete"
        isLoading={deleting}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  )
}
