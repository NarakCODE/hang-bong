"use client"

import * as React from "react"
import type { InboxQuickReply } from "@hangbong/contracts"
import { RiAddLine, RiDeleteBinLine, RiPencilLine } from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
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
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSkeleton,
} from "@/components/ui/data-table"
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

export default function QuickRepliesPageClient() {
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

  const newReplyButton = (
    <Button
      size="small"
      leadingIcon={RiAddLine}
      type="button"
      onClick={startCreate}
    >
      {isKm ? "បន្ថែមចម្លើយ" : "New quick reply"}
    </Button>
  )

  const renderActions = (item: InboxQuickReply) => (
    <div className="flex shrink-0 items-center justify-end gap-1">
      <IconButton
        icon={RiPencilLine}
        type="button"
        aria-label={
          isKm ? `កែសម្រួល /${item.shortcut}` : `Edit /${item.shortcut}`
        }
        onClick={() => startEdit(item)}
      />
      <IconButton
        icon={RiDeleteBinLine}
        type="button"
        aria-label={isKm ? `លុប /${item.shortcut}` : `Delete /${item.shortcut}`}
        onClick={() => setDeleteTarget(item)}
      />
    </div>
  )

  const renderMessage = (item: InboxQuickReply) => (
    <div className="flex min-w-0 flex-col gap-0.5">
      {item.bodyEn ? (
        <p className="line-clamp-2 text-body-2-regular wrap-anywhere text-text-secondary">
          {item.bodyEn}
        </p>
      ) : null}
      {item.bodyKm ? (
        <p className="line-clamp-2 text-body-2-regular leading-relaxed wrap-anywhere text-text-secondary">
          {item.bodyKm}
        </p>
      ) : null}
    </div>
  )

  return (
    <div className="flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1
            className={cx(
              "text-title-1-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "ចម្លើយរហ័ស" : "Quick replies"}
          </h1>
          <p
            className={cx(
              "text-body-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm
              ? "វាយ / ក្នុងប្រអប់ផ្ញើសារដើម្បីបញ្ចូលចម្លើយដែលបានរក្សាទុក។"
              : "Type / in the inbox composer to insert saved replies."}
          </p>
        </div>
        {canManage && quickReplies.length > 0 ? (
          <div className="flex shrink-0">{newReplyButton}</div>
        ) : null}
      </div>

      <DataTableCard>
        {quickRepliesQuery.loading && quickReplies.length === 0 ? (
          <DataTableSkeleton
            label={isKm ? "កំពុងផ្ទុកចម្លើយរហ័ស" : "Loading quick replies"}
            rows={4}
            columns={canManage ? 4 : 3}
          />
        ) : quickRepliesQuery.error && quickReplies.length === 0 ? (
          <DashboardQueryError
            title={
              isKm ? "មិនអាចផ្ទុកចម្លើយរហ័សបានទេ" : "Could not load quick replies"
            }
            message={quickRepliesQuery.error.message}
            onRetry={() => void quickRepliesQuery.refresh()}
            retrying={quickRepliesQuery.refreshing}
            framed={false}
          />
        ) : quickReplies.length === 0 ? (
          <DataTableMessage>
            <EmptyState
              figure="no-prompts"
              size="section"
              title={isKm ? "មិនទាន់មានចម្លើយរហ័សទេ" : "No quick replies yet"}
              description={
                isKm
                  ? "រក្សាទុកចម្លើយអំពីការដឹកជញ្ជូន ការទូទាត់ និងម៉ោងបើកហាង ជាពាក្យកាត់ /។"
                  : "Save common delivery, payment, and store hours replies as /slash shortcuts."
              }
              actions={canManage ? newReplyButton : undefined}
            />
          </DataTableMessage>
        ) : (
          <>
            <DataTableList className="sm:hidden">
              {quickReplies.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 px-3 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="font-mono text-body-medium wrap-anywhere text-accent-600">
                      /{item.shortcut}
                    </span>
                    <span className="text-body-medium leading-relaxed wrap-anywhere text-text-primary">
                      {item.title}
                    </span>
                    {renderMessage(item)}
                  </div>
                  {canManage ? renderActions(item) : null}
                </div>
              ))}
            </DataTableList>

            <div className="hidden sm:block">
              <Table
                aria-label={isKm ? "ចម្លើយរហ័ស" : "Quick replies"}
                className="w-full table-fixed"
              >
                <TableHeader>
                  <TableColumn isRowHeader className="w-1/5">
                    {isKm ? "ពាក្យកាត់" : "Shortcut"}
                  </TableColumn>
                  <TableColumn className="w-1/4">
                    {isKm ? "ចំណងជើង" : "Title"}
                  </TableColumn>
                  <TableColumn className="w-auto">
                    {isKm ? "សារ" : "Message"}
                  </TableColumn>
                  {canManage ? (
                    <TableColumn className="w-24 text-end">
                      <span className="sr-only">
                        {isKm ? "សកម្មភាព" : "Actions"}
                      </span>
                    </TableColumn>
                  ) : null}
                </TableHeader>
                <TableBody>
                  {quickReplies.map((item) => (
                    <TableRow key={item.id} id={item.id}>
                      <TableCell>
                        <span className="block truncate font-mono text-body-medium text-accent-600">
                          /{item.shortcut}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="block truncate text-body-medium leading-relaxed text-text-primary">
                          {item.title}
                        </span>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        {renderMessage(item)}
                      </TableCell>
                      {canManage ? (
                        <TableCell>{renderActions(item)}</TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </DataTableCard>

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
            id="quick-reply-form"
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
            type="button"
            disabled={saving}
            onClick={resetForm}
          >
            Cancel
          </Button>
          <LoadingButton
            isLoading={saving}
            type="submit"
            form="quick-reply-form"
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
