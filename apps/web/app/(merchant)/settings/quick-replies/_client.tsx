"use client"

import * as React from "react"
import type { InboxQuickReply } from "@hangbong/contracts"
import {
  RiAddLine,
  RiCheckLine,
  RiDeleteBinLine,
  RiPencilLine,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { toast } from "@/lib/toast"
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
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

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
          toast.warning(res.message)
          return
        }
        setCachedQuickReplies(
          quickReplies.map((item) => (item.id === editingId ? res.data : item))
        )
        toast.success(`Updated /${res.data.shortcut}`)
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
        toast.warning(res.message)
        return
      }
      setCachedQuickReplies(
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
    if (!deleteTarget || deletingRef.current || !activeStore.id) return
    deletingRef.current = true
    setDeleting(true)
    try {
      const targetId = deleteTarget.id
      const res = await runServerAction(() =>
        deleteQuickReply(activeStore.id, targetId, impersonation?.id)
      )
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      setCachedQuickReplies(quickReplies.filter((item) => item.id !== targetId))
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
              variant="secondary"
              size="small"
              leadingIcon={RiAddLine}
              type="button"
              onClick={startCreate}
            >
              {isKm ? "បន្ថែមចម្លើយ" : "New quick reply"}
            </Button>
          ) : null
        }
      >
        {quickRepliesQuery.loading && quickReplies.length === 0 ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading quick replies"
            className="divide-y divide-separator-border"
          >
            {Array.from({ length: 3 }).map((_, index) => (
              <div
                key={index}
                className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-center gap-2">
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: "72px" }}
                    />
                    <Skeleton
                      shape="text"
                      className="h-3.5"
                      style={{ width: index === 1 ? "148px" : "116px" }}
                    />
                  </div>
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: index === 0 ? "68%" : "54%" }}
                  />
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Skeleton
                    className="rounded-md"
                    style={{ width: "28px", height: "28px" }}
                  />
                  <Skeleton
                    className="rounded-md"
                    style={{ width: "28px", height: "28px" }}
                  />
                </div>
              </div>
            ))}
          </div>
        ) : quickReplies.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              figure="no-prompts"
              size="inline"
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
          ))
        )}
      </SettingsGroup>

      <Modal
        isOpen={formOpen && canManage}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !savingRef.current) resetForm()
        }}
        size="lg"
      >
        <ModalHeader
          title={
            editingId
              ? isKm
                ? "កែសម្រួលចម្លើយរហ័ស"
                : "Edit quick reply"
              : isKm
                ? "បន្ថែមចម្លើយ"
                : "New quick reply"
          }
          description={
            editingId
              ? isKm
                ? "កែប្រែពាក្យកាត់ / ឬខ្លឹមសារចម្លើយរហ័សនេះ។"
                : "Update the /slash shortcut or saved reply copy."
              : isKm
                ? "វាយ / ក្នុងប្រអប់ផ្ញើសារដើម្បីបញ្ចូលចម្លើយរហ័សនេះ។"
                : "Create a /slash shortcut to insert quickly in the inbox composer."
          }
        />
        <ModalBody>
          <form
            id="quick-reply-settings-form"
            onSubmit={handleSave}
            className="flex flex-col gap-4"
          >
            <div className="grid items-start gap-x-3 gap-y-4 sm:grid-cols-2">
              <Input
                label="Shortcut"
                placeholder="delivery"
                value={shortcut}
                errorMessage={
                  isReservedShortcutInput
                    ? `/${normalizedShortcutInput} is reserved (/khqr, /item, /order, /km, /en).`
                    : undefined
                }
                hint="Lowercase letters, numbers, - or _"
                autoFocus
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
                  fieldClassName="[&_textarea]:leading-relaxed"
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
                  fieldClassName="[&_textarea]:leading-relaxed"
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
          </form>
        </ModalBody>
        <ModalFooter>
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
            form="quick-reply-settings-form"
          >
            {editingId ? "Save reply" : "Create reply"}
          </LoadingButton>
        </ModalFooter>
      </Modal>

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null)
        }}
        title={
          deleteTarget
            ? `Delete /${deleteTarget.shortcut}?`
            : "Delete quick reply?"
        }
        description="Agents will no longer see this shortcut when typing / in the inbox composer."
        confirmLabel="Delete"
        isLoading={deleting}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
