"use client"

import * as React from "react"
import type { InboxConversationItem } from "@hangbong/contracts"
import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { useDrawerStore } from "@workspace/ui/components/ui/drawer"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  formatCustomerName,
  formatTelegramHandle,
} from "@/components/inbox/inbox-utils"
import {
  getUserAvatarUrl,
  STORE_ROLE_META,
  type Locale,
} from "@/lib/hangbong-types"
import type { InternalNoteRecord } from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { SquareLock02Icon } from "@hugeicons/core-free-icons";

interface InboxGovernanceSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  conversation: InboxConversationItem | null
  locale: Locale
  assignments?: Record<string, string>
  internalNotes?: InternalNoteRecord[]
  onAssignEntity?: (entityKey: string, assigneeName: string) => void
  onAddInternalNote?: (
    entityType: "order" | "conversation",
    entityId: string,
    body: string
  ) => void
}

function formatNoteTimestamp(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

export function InboxGovernanceSheet({
  open,
  onOpenChange,
  conversation,
  locale,
  assignments: externalAssignments,
  internalNotes: externalInternalNotes,
  onAssignEntity,
  onAddInternalNote,
}: InboxGovernanceSheetProps) {
  const { staff, ownerProfile } = useHangBong()
  const [localAssignments, setLocalAssignments] = React.useState<
    Record<string, string>
  >({})
  const [localInternalNotes, setLocalInternalNotes] = React.useState<
    InternalNoteRecord[]
  >([])
  const assignments = externalAssignments ?? localAssignments
  const internalNotes = externalInternalNotes ?? localInternalNotes

  const assignEntity = React.useCallback(
    (entityKey: string, assigneeName: string) => {
      if (onAssignEntity) {
        onAssignEntity(entityKey, assigneeName)
      } else {
        setLocalAssignments((prev) => ({ ...prev, [entityKey]: assigneeName }))
      }
    },
    [onAssignEntity]
  )

  const addInternalNote = React.useCallback(
    (entityType: "order" | "conversation", entityId: string, body: string) => {
      if (onAddInternalNote) {
        onAddInternalNote(entityType, entityId, body)
        return
      }
      const authorName = ownerProfile.name.trim() || "Store Owner"
      setLocalInternalNotes((prev) => [
        {
          id: `note_${Date.now().toString(36)}`,
          entityType,
          entityId,
          authorName,
          body,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ])
    },
    [onAddInternalNote, ownerProfile.name]
  )

  const [lastConversation, setLastConversation] =
    React.useState<InboxConversationItem | null>(conversation)
  const [noteDraft, setNoteDraft] = React.useState("")

  if (conversation && conversation.id !== lastConversation?.id) {
    setLastConversation(conversation)
  }

  const activeConv = conversation ?? lastConversation
  const entityKey = activeConv ? `conv:${activeConv.id}` : ""
  const currentAssignee = entityKey ? (assignments[entityKey] ?? "") : ""

  const staffOptions = React.useMemo(() => {
    const items: Array<{ id: string; name: string; roleLabel: string }> = []
    const seen = new Set<string>()
    for (const member of staff) {
      const cleanName = member.name.trim()
      if (!cleanName || seen.has(cleanName.toLowerCase())) continue
      seen.add(cleanName.toLowerCase())
      items.push({
        id: member.id,
        name: cleanName,
        roleLabel: STORE_ROLE_META[member.role].label,
      })
    }
    if (
      ownerProfile.name.trim() &&
      !seen.has(ownerProfile.name.trim().toLowerCase())
    ) {
      items.unshift({
        id: "owner",
        name: ownerProfile.name.trim(),
        roleLabel: "Owner",
      })
    }
    return items
  }, [ownerProfile.name, staff])

  const conversationNotes = React.useMemo(() => {
    if (!activeConv) return []
    return internalNotes.filter(
      (note) =>
        note.entityType === "conversation" && note.entityId === activeConv.id
    )
  }, [activeConv, internalNotes])

  const handleAssignChange = (nextValue: string) => {
    if (!activeConv) return
    const nextAssignee = nextValue === "__unassigned__" ? "" : nextValue
    assignEntity(`conv:${activeConv.id}`, nextAssignee)
    toast.success({
      heading: nextAssignee
        ? `Assigned conversation to ${nextAssignee}`
        : "Conversation unassigned",
    })
  }

  const handleAddNote = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeConv) return
    const clean = noteDraft.trim()
    if (!clean) {
      toast.warning({ heading: "Write an internal note before saving" })
      return
    }
    addInternalNote("conversation", activeConv.id, clean)
    setNoteDraft("")
    toast.success({ heading: "Internal staff note saved" })
  }

  const customerName = activeConv
    ? formatCustomerName(activeConv.customer)
    : ""
  const customerHandle = activeConv
    ? formatTelegramHandle(activeConv.customer.telegramUsername)
    : null

  const INBOX_GOVERNANCE_DRAWER_ID = "inbox-governance"
  const onOpenChangeRef = React.useRef(onOpenChange)
  const wasOpenRef = React.useRef(false)
  const programmaticCloseRef = React.useRef(false)

  React.useEffect(() => {
    onOpenChangeRef.current = onOpenChange
  }, [onOpenChange])

  const drawerContent = !activeConv ? (
    <div className="flex flex-1 items-center justify-center py-10">
      <EmptyState
        size="inline"
        icon="user-plus"
        title="No conversation selected"
        description="Select a Telegram conversation to assign staff or add internal notes."
      />
    </div>
  ) : (
    <div className="flex flex-col gap-5">
      <p className="text-body-mini-regular text-text-secondary">
        {`${customerName}${customerHandle ? ` (${customerHandle})` : ""}`}
      </p>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-body-small-medium text-text-primary">
              Assigned teammate
            </h2>
            {currentAssignee ? (
              <Badge title={currentAssignee} type="blue" size="micro" />
            ) : (
              <Badge title="Unassigned" type="gray" size="micro" />
            )}
          </div>

          <Dropdown>
            <Dropdown.Trigger
              fullSizeAndButtonWithChevronToTheRight
              size="regular"
              iconStart="user-plus"
            >
              {currentAssignee || "Unassigned"}
            </Dropdown.Trigger>
            <Dropdown.Content fullWidth>
              <Dropdown.RadioGroup
                value={currentAssignee || "__unassigned__"}
                onValueChange={handleAssignChange}
              >
                <Dropdown.RadioItem value="__unassigned__">
                  Unassigned
                </Dropdown.RadioItem>
                {staffOptions.map((member) => (
                  <Dropdown.RadioItem key={member.id} value={member.name}>
                    {member.name} ({member.roleLabel})
                  </Dropdown.RadioItem>
                ))}
              </Dropdown.RadioGroup>
            </Dropdown.Content>
          </Dropdown>

          <Separator className="my-2" />

          <div className="flex items-start gap-2 rounded-lg bg-amber-muted-fill px-3 py-2.5 text-amber-emphasis">
            <HugeiconsIcon icon={SquareLock02Icon} strokeWidth={2} aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <p className="text-body-mini-regular">
              Private team notes only. Customers never see these messages on
              Telegram.
            </p>
          </div>

          <form onSubmit={handleAddNote} className="flex flex-col gap-2.5">
            <Textarea
              label="New internal note"
              placeholder="Record VIP preferences, refund context, or delivery follow-up for staff..."
              value={noteDraft}
              onChange={(event) => setNoteDraft(event.target.value)}
              rows={4}
            />
            <div className="flex justify-end">
              <Button type="submit" mode="primary" size="small">
                Add internal note
              </Button>
            </div>
          </form>
        </section>

        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-body-small-medium text-text-primary">
              Staff-only internal notes
            </h2>
            <span className="text-body-mini-regular text-text-tertiary tabular-nums">
              {conversationNotes.length}
            </span>
          </div>

          {conversationNotes.length === 0 ? (
            <EmptyState
              size="inline"
              icon="file-text"
              title="No internal notes yet"
              description="Leave private team context for shift handovers."
            />
          ) : (
            <div className="flex flex-col divide-y divide-border-gray">
              {conversationNotes.map((note) => (
                <div
                  key={note.id}
                  className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Avatar
                        src={getUserAvatarUrl(note.authorName)}
                        fallbackText={note.authorName}
                        imageAlt={note.authorName}
                        size={22}
                        textSize="small"
                        className="rounded-full"
                      />
                      <span className="truncate text-body-mini-medium text-text-primary">
                        {note.authorName}
                      </span>
                    </div>
                    <span className="shrink-0 text-body-micro-regular text-text-tertiary tabular-nums">
                      {formatNoteTimestamp(note.createdAt)}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-body-small-regular text-text-secondary">
                    {note.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )

  const drawerHeader = {
    title: (
      <span className={cn(locale === "km" && "leading-relaxed")}>
        {locale === "km"
          ? "ការចាត់តាំង និងកំណត់ចំណាំផ្ទៃក្នុង"
          : "Assignment & internal notes"}
      </span>
    ),
    showCloseButton: true,
  }

  const drawerFooter = {
    customRenderer: ({ closeDrawer }: { closeDrawer: () => void }) => (
      <div className="flex justify-end gap-2 border-t border-fill-quaternary p-4">
        <Button type="button" mode="secondary" onClick={closeDrawer}>
          Close
        </Button>
      </div>
    ),
  }

  React.useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(INBOX_GOVERNANCE_DRAWER_ID)
        programmaticCloseRef.current = false
      }
      return
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true
      useDrawerStore.getState().openDrawer({
        id: INBOX_GOVERNANCE_DRAWER_ID,
        placement: "right",
        width: 800,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
        onClose: () => {
          wasOpenRef.current = false
          if (!programmaticCloseRef.current) {
            onOpenChangeRef.current(false)
          }
        },
      })
    } else {
      useDrawerStore.getState().updateDrawer(INBOX_GOVERNANCE_DRAWER_ID, {
        width: 800,
        header: drawerHeader,
        content: drawerContent,
        footer: drawerFooter,
      })
    }
  })

  React.useEffect(() => {
    return () => {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        programmaticCloseRef.current = true
        useDrawerStore.getState().closeDrawer(INBOX_GOVERNANCE_DRAWER_ID)
        programmaticCloseRef.current = false
      }
    }
  }, [])

  return null
}
