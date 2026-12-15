"use client"

import * as React from "react"
import type { InboxQuickReply } from "@hangbong/contracts"
import { Add01Icon, Delete02Icon, EditIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dialog } from "@workspace/ui/components/ui/dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { SettingsGroup } from "@/components/dashboard/settings-group"
import { runServerAction, useQuickReplies } from "@/hooks"
import {
  createQuickReply,
  deleteQuickReply,
  updateQuickReply,
} from "@/lib/api/inbox"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  isReservedSlashShortcut,
  normalizeSlashShortcut,
} from "@/lib/inbox-slash-commands"
import { useAppQueryClient, useMerchantQueryScope } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { cn } from "@/lib/utils"

export default function SettingsQuickRepliesPage() {
  const queryClient = useAppQueryClient()
  const { activeStore, role, locale } = useHangBong()
  const impersonation = useImpersonationSession()
  const isKm = locale === "km"
  const canManage =
    !impersonation &&
    (hasStorePermission(role, "inbox:reply") ||
      hasStorePermission(role, "settings:channels"))

  const { scope: merchantScope } = useMerchantQueryScope(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const quickRepliesQuery = useQuickReplies(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const quickReplies = quickRepliesQuery.data ?? []

  const [formOpen, setFormOpen] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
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

  const setCachedQuickReplies = (next: InboxQuickReply[]) => {
    queryClient.setQueryData<InboxQuickReply[]>(
      queryKeys.quickReplies(merchantScope),
      next
    )
  }

  const resetForm = () => {
    setEditingId(null)
    setShortcut("")
    setTitle("")
    setBodyEn("")
    setBodyKm("")
    setFormOpen(false)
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
    if (savingRef.current || !canManage || !activeStore.id) return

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
            activeStore.id,
            editingId,
            {
              shortcut: cleanShortcut,
              title: cleanTitle,
              bodyEn: cleanBodyEn,
              bodyKm: cleanBodyKm,
            },
            undefined
          )
        )
        if (!res.ok) {
          toast.warning({ heading: res.message })
          return
        }
        setCachedQuickReplies(
          quickReplies.map((item) => (item.id === editingId ? res.data : item))
        )
        toast.success({ heading: `Updated /${res.data.shortcut}` })
        resetForm()
        return
      }

      const res = await runServerAction(() =>
        createQuickReply(
          activeStore.id,
          {
            shortcut: cleanShortcut,
            title: cleanTitle,
            bodyEn: cleanBodyEn,
            bodyKm: cleanBodyKm,
          },
          undefined
        )
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setCachedQuickReplies(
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
    if (!deleteTarget || deletingRef.current || !activeStore.id) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const targetId = deleteTarget.id
      const res = await runServerAction(() =>
        deleteQuickReply(activeStore.id, targetId, impersonation?.id)
      )
      if (!res.ok) {
        toast.warning({ heading: res.message })
        return
      }
      setCachedQuickReplies(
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
    <div id="settings-quick-replies" className="flex flex-col gap-6">
      <SettingsGroup
        description={
          isKm
            ? "វាយ / ក្នុងប្រអប់ផ្ញើសារដើម្បីបញ្ចូលចម្លើយដែលបានរក្សាទុក។"
            : "Type / in the inbox composer to insert saved replies."
        }
        action={
          canManage ? (
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={Add01Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={startCreate}
            >
              {isKm ? "បន្ថែមចម្លើយ" : "New quick reply"}
            </Button>
          ) : null
        }
      >
        {quickRepliesQuery.loading && quickReplies.length === 0 ? (
          <SkeletonGroup
            label="Loading quick replies"
            className="divide-y divide-border-gray"
          >
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <SkeletonText variant="text-body-small-medium" width="72px" />
                    <SkeletonText variant="text-body-small-medium" width={index === 1 ? "148px" : "116px"} />
                  </div>
                  <SkeletonText variant="text-body-mini-regular" width={index === 0 ? "68%" : "54%"} />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Skeleton width="28px" height="28px" className="rounded-md" />
                  <Skeleton width="28px" height="28px" className="rounded-md" />
                </div>
              </div>
            ))}
          </SkeletonGroup>
        ) : quickReplies.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              size="inline"
              icon="message"
              title="No quick replies yet"
              description="Save common delivery, payment, and store hours replies as /slash shortcuts."
            />
          </div>
        ) : (
          quickReplies.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5"
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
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
                    <HugeiconsIcon
                      icon={EditIcon}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                  </Button>
                  <Button
                    type="button"
                    mode="ghost"
                    size="icon-sm"
                    aria-label={`Delete /${item.shortcut}`}
                    onClick={() => setDeleteTarget(item)}
                  >
                    <HugeiconsIcon
                      icon={Delete02Icon}
                      strokeWidth={2}
                      aria-hidden="true"
                      className="text-red-emphasis"
                    />
                  </Button>
                </div>
              ) : null}
            </div>
          ))
        )}
      </SettingsGroup>

      <Dialog
        open={formOpen && canManage}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !savingRef.current) resetForm()
        }}
      >
        <Dialog.Content
          variant="structured"
          size="lg"
          contentPadding="regions"
          hasAccessibleTitle
          hasAccessibleDescription
        >
          <Dialog.Header divider className="flex-row items-start justify-between gap-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <Dialog.Title
                className={cn(
                  "text-title-mini-medium text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                {editingId
                  ? isKm
                    ? "កែសម្រួលចម្លើយរហ័ស"
                    : "Edit quick reply"
                  : isKm
                    ? "បន្ថែមចម្លើយ"
                    : "New quick reply"}
              </Dialog.Title>
              <Dialog.Description
                className={cn(
                  "text-body-small-regular text-text-secondary",
                  isKm && "leading-relaxed"
                )}
              >
                {editingId
                  ? isKm
                    ? "កែប្រែពាក្យកាត់ / ឬខ្លឹមសារចម្លើយរហ័សនេះ។"
                    : "Update the /slash shortcut or saved reply copy."
                  : isKm
                    ? "វាយ / ក្នុងប្រអប់ផ្ញើសារដើម្បីបញ្ចូលចម្លើយរហ័សនេះ។"
                    : "Create a /slash shortcut to insert quickly in the inbox composer."}
              </Dialog.Description>
            </div>
            <Dialog.CloseButton disabled={saving} />
          </Dialog.Header>

          <Dialog.Body scrollShadow>
            <form
              id="quick-reply-settings-form"
              onSubmit={handleSave}
              className="flex flex-col gap-4"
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
                      ? `/${normalizedShortcutInput} is reserved (/khqr, /item, /order, /km, /en).`
                      : undefined
                  }
                  hint="Lowercase letters, numbers, - or _"
                  reserveFeedbackSpace
                  autoFocus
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
            </form>
          </Dialog.Body>

          <Dialog.Footer divider>
            <Button
              type="button"
              mode="ghost"
              disabled={saving}
              onClick={resetForm}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="quick-reply-settings-form"
              mode="primary"
              iconStart="check"
              loading={{ isLoading: saving }}
            >
              {editingId ? "Save reply" : "Create reply"}
            </Button>
          </Dialog.Footer>
        </Dialog.Content>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null)
        }}
        title={
          deleteTarget ? `Delete /${deleteTarget.shortcut}?` : "Delete quick reply?"
        }
        description="Agents will no longer see this shortcut when typing / in the inbox composer."
        confirmText="Delete"
        variant="destructive"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
