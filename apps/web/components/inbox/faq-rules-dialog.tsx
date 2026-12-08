"use client"

import * as React from "react"
import { Badge } from "@workspace/ui/components/ui/badge"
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
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Separator } from "@workspace/ui/components/ui/separator"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import type { Locale } from "@/lib/hangbong-types"
import {
  matchFaqRule,
  type FaqMatchMode,
  type FaqRuleRecord,
} from "@/lib/static-mvp-helpers"
import { cn } from "@/lib/utils"
import { HugeiconsIcon } from "@hugeicons/react";
import { EditIcon, Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons";

interface FaqRulesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  locale: Locale
  canManage?: boolean
}

const MATCH_MODE_LABELS: Record<FaqMatchMode, string> = {
  contains: "Contains keyword",
  starts_with: "Starts with",
  exact: "Exact match",
}

export function FaqRulesDialog({
  open,
  onOpenChange,
  locale,
  canManage = true,
}: FaqRulesDialogProps) {
  const [faqRules, setFaqRules] = React.useState<FaqRuleRecord[]>([])

  const upsertFaqRule = React.useCallback(
    (rule: Omit<FaqRuleRecord, "id" | "updatedAt"> & { id?: string }) => {
      const updatedAt = new Date().toISOString()
      setFaqRules((prev) => {
        if (rule.id) {
          return prev.map((item) =>
            item.id === rule.id
              ? { ...item, ...rule, id: item.id, updatedAt }
              : item
          )
        }
        return [
          {
            ...rule,
            id: `faq_${Date.now().toString(36)}`,
            updatedAt,
          },
          ...prev,
        ]
      })
    },
    []
  )

  const toggleFaqRule = React.useCallback((id: string) => {
    setFaqRules((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              enabled: !item.enabled,
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    )
  }, [])

  const deleteFaqRule = React.useCallback((id: string) => {
    setFaqRules((prev) => prev.filter((item) => item.id !== id))
  }, [])

  const [formOpen, setFormOpen] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [title, setTitle] = React.useState("")
  const [keywordsText, setKeywordsText] = React.useState("")
  const [matchMode, setMatchMode] = React.useState<FaqMatchMode>("contains")
  const [priorityText, setPriorityText] = React.useState("80")
  const [replyTextEn, setReplyTextEn] = React.useState("")
  const [replyTextKm, setReplyTextKm] = React.useState("")
  const [enabled, setEnabled] = React.useState(true)

  const [deleteTarget, setDeleteTarget] = React.useState<FaqRuleRecord | null>(
    null
  )

  const [simMessage, setSimMessage] = React.useState("")
  const [simBotPaused, setSimBotPaused] = React.useState(false)

  const sortedRules = React.useMemo(
    () => [...faqRules].sort((a, b) => b.priority - a.priority),
    [faqRules]
  )

  const resetForm = React.useCallback(() => {
    setFormOpen(false)
    setEditingId(null)
    setTitle("")
    setKeywordsText("")
    setMatchMode("contains")
    setPriorityText("80")
    setReplyTextEn("")
    setReplyTextKm("")
    setEnabled(true)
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
    setTitle("")
    setKeywordsText("")
    setMatchMode("contains")
    setPriorityText("80")
    setReplyTextEn("")
    setReplyTextKm("")
    setEnabled(true)
    setFormOpen(true)
  }

  const startEdit = (rule: FaqRuleRecord) => {
    setEditingId(rule.id)
    setTitle(rule.title)
    setKeywordsText(rule.keywords.join(", "))
    setMatchMode(rule.matchMode)
    setPriorityText(String(rule.priority))
    setReplyTextEn(rule.replyTextEn)
    setReplyTextKm(rule.replyTextKm)
    setEnabled(rule.enabled)
    setFormOpen(true)
  }

  const handleSaveRule = (event: React.FormEvent) => {
    event.preventDefault()
    if (!canManage) return

    const cleanTitle = title.trim()
    const keywords = keywordsText
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
    const cleanEn = replyTextEn.trim()
    const cleanKm = replyTextKm.trim()
    const priority = Math.max(
      1,
      Math.min(999, Number.parseInt(priorityText, 10) || 50)
    )

    if (!cleanTitle || keywords.length === 0 || (!cleanEn && !cleanKm)) {
      toast.warning({
        heading: "Title, at least one keyword, and one reply are required",
      })
      return
    }

    upsertFaqRule({
      id: editingId ?? undefined,
      title: cleanTitle,
      keywords,
      matchMode,
      priority,
      replyTextEn: cleanEn,
      replyTextKm: cleanKm,
      enabled,
    })

    toast.success({
      heading: editingId
        ? `Updated "${cleanTitle}"`
        : `Created FAQ rule "${cleanTitle}"`,
    })
    resetForm()
  }

  const handleConfirmDelete = () => {
    if (!deleteTarget) return
    deleteFaqRule(deleteTarget.id)
    if (editingId === deleteTarget.id) resetForm()
    toast.success({ heading: `Deleted "${deleteTarget.title}"` })
    setDeleteTarget(null)
  }

  const trimmedSim = simMessage.trim()
  const simulatedMatch = React.useMemo(() => {
    if (!trimmedSim || simBotPaused) return null
    return matchFaqRule(trimmedSim, faqRules)
  }, [faqRules, simBotPaused, trimmedSim])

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
                {locale === "km"
                  ? "ច្បាប់ឆ្លើយតបស្វ័យប្រវត្តិ FAQ"
                  : "Automated FAQ rules"}
              </DialogTitle>
              <DialogCloseButton />
            </div>
            <DialogDescription>
              Automatically reply to common Khmer and English customer questions
              when the bot is active.
            </DialogDescription>
          </DialogHeader>

          <DialogBody className="flex max-h-[68vh] flex-col gap-4 overflow-y-auto">
            <div className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-body-small-medium text-text-primary">
                  Live FAQ simulator
                </span>
                <Switch
                  title="Bot paused (human handover)"
                  slim
                  checked={simBotPaused}
                  onCheckedChange={setSimBotPaused}
                />
              </div>

              <Input
                aria-label="Simulate incoming customer message"
                placeholder="Type a Khmer or English message (e.g. ថ្លៃដឹកប៉ុន្មាន? or What are your hours?)"
                value={simMessage}
                onChange={(event) => setSimMessage(event.target.value)}
              />

              {trimmedSim ? (
                simBotPaused ? (
                  <div className="flex flex-col gap-1 rounded-md bg-amber-muted-fill px-3 py-2.5">
                    <span className="text-body-mini-medium text-amber-emphasis">
                      Bot silent during human handover
                    </span>
                    <span className="text-body-mini-regular text-amber-emphasis">
                      FAQ auto-replies stay suppressed while a staff member is
                      handling the conversation.
                    </span>
                  </div>
                ) : simulatedMatch ? (
                  <div className="flex flex-col gap-1.5 rounded-md bg-bg-primary p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        title={`Matched: ${simulatedMatch.title}`}
                        type="green"
                        size="small"
                      />
                      <Badge
                        title={MATCH_MODE_LABELS[simulatedMatch.matchMode]}
                        type="gray"
                        size="micro"
                      />
                      <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                        Priority {simulatedMatch.priority}
                      </span>
                    </div>
                    {simulatedMatch.replyTextEn ? (
                      <p className="text-body-mini-regular text-text-primary">
                        {simulatedMatch.replyTextEn}
                      </p>
                    ) : null}
                    {simulatedMatch.replyTextKm ? (
                      <p className="text-body-mini-regular leading-relaxed text-text-secondary">
                        {simulatedMatch.replyTextKm}
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-body-mini-regular text-text-secondary">
                    {trimmedSim.startsWith("/")
                      ? "Slash commands bypass FAQ keyword matching."
                      : "No active FAQ rule matched this message."}
                  </p>
                )
              ) : (
                <p className="text-body-mini-regular text-text-tertiary">
                  Test how incoming Telegram messages trigger your highest
                  priority active rule.
                </p>
              )}
            </div>

            {formOpen && canManage ? (
              <form
                onSubmit={handleSaveRule}
                className="flex flex-col gap-3 rounded-lg bg-bg-secondary p-4"
              >
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  <Input
                    label="Rule title"
                    placeholder="Delivery fee & timing"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    reserveFeedbackSpace
                  />
                  <Input
                    label="Keywords (Khmer & English)"
                    placeholder="delivery, shipping, ដឹកជញ្ជូន, ថ្លៃដឹក"
                    value={keywordsText}
                    onChange={(event) => setKeywordsText(event.target.value)}
                    hint="Separate keywords with commas"
                    reserveFeedbackSpace
                  />
                </div>

                <div className="grid items-start gap-3 sm:grid-cols-3">
                  <div className="flex flex-col gap-2 sm:col-span-2">
                    <span className="text-body-small-medium text-text-primary">
                      Match mode
                    </span>
                    <Dropdown>
                      <Dropdown.Trigger
                        fullSizeAndButtonWithChevronToTheRight
                        size="regular"
                      >
                        {MATCH_MODE_LABELS[matchMode]}
                      </Dropdown.Trigger>
                      <Dropdown.Content fullWidth>
                        <Dropdown.RadioGroup
                          value={matchMode}
                          onValueChange={(value) =>
                            setMatchMode(value as FaqMatchMode)
                          }
                        >
                          <Dropdown.RadioItem value="contains">
                            Contains keyword
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="starts_with">
                            Starts with
                          </Dropdown.RadioItem>
                          <Dropdown.RadioItem value="exact">
                            Exact match
                          </Dropdown.RadioItem>
                        </Dropdown.RadioGroup>
                      </Dropdown.Content>
                    </Dropdown>
                  </div>

                  <Input
                    label="Priority"
                    type="number"
                    min="1"
                    max="999"
                    value={priorityText}
                    onChange={(event) => setPriorityText(event.target.value)}
                    hint="Higher matches first"
                    reserveFeedbackSpace
                  />
                </div>

                <div className="flex flex-col gap-2">
                  <span className="text-body-small-medium text-text-primary">
                    Reply
                  </span>
                  <div className="flex flex-col gap-2.5">
                    <Textarea
                      label={
                        <span className="text-body-mini-medium text-text-secondary">
                          English
                        </span>
                      }
                      placeholder="Phnom Penh delivery is $1.50 within 1-2 hours."
                      value={replyTextEn}
                      onChange={(event) => setReplyTextEn(event.target.value)}
                      rows={2}
                    />
                    <Textarea
                      label={
                        <span className="text-body-mini-medium text-text-secondary">
                          Khmer
                        </span>
                      }
                      placeholder="ការដឹកជញ្ជូននៅភ្នំពេញ $1.50 ប្រើពេល ១-២ ម៉ោង។"
                      value={replyTextKm}
                      onChange={(event) => setReplyTextKm(event.target.value)}
                      rows={2}
                      contentClassName="leading-relaxed"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Switch
                    title="Rule enabled"
                    slim
                    checked={enabled}
                    onCheckedChange={setEnabled}
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      mode="ghost"
                      size="small"
                      onClick={resetForm}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" mode="primary" size="small">
                      {editingId ? "Save rule" : "Create rule"}
                    </Button>
                  </div>
                </div>
              </form>
            ) : null}

            {!formOpen && canManage ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-body-small-regular text-text-secondary tabular-nums">
                  {faqRules.length} {faqRules.length === 1 ? "rule" : "rules"}{" "}
                  configured
                </span>
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                  onClick={startCreate}
                >
                  New FAQ rule
                </Button>
              </div>
            ) : null}

            {sortedRules.length > 0 ? <Separator /> : null}

            {sortedRules.length === 0 ? (
              <EmptyState
                size="section"
                icon="bot"
                title="No FAQ rules yet"
                description="Add Khmer and English keyword rules to answer repetitive delivery and payment questions."
              />
            ) : (
              <div className="flex flex-col divide-y divide-border-gray">
                {sortedRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-body-small-medium text-text-primary">
                          {rule.title}
                        </span>
                        <Badge
                          title={MATCH_MODE_LABELS[rule.matchMode]}
                          type="gray"
                          size="micro"
                        />
                        <span className="text-body-micro-regular text-text-tertiary tabular-nums">
                          Priority {rule.priority}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {rule.keywords.map((keyword) => (
                          <Badge
                            key={keyword}
                            title={keyword}
                            type="blue"
                            size="micro"
                          />
                        ))}
                      </div>

                      {rule.replyTextEn ? (
                        <p className="text-body-mini-regular text-text-secondary">
                          {rule.replyTextEn}
                        </p>
                      ) : null}
                      {rule.replyTextKm ? (
                        <p className="text-body-mini-regular leading-relaxed text-text-tertiary">
                          {rule.replyTextKm}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        checked={rule.enabled}
                        disabled={!canManage}
                        aria-label={`Toggle ${rule.title}`}
                        onCheckedChange={() => toggleFaqRule(rule.id)}
                      />
                      {canManage ? (
                        <div className="flex items-center gap-0.5">
                          <Button
                            type="button"
                            mode="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${rule.title}`}
                            onClick={() => startEdit(rule)}
                          >
                            <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            mode="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${rule.title}`}
                            onClick={() => setDeleteTarget(rule)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className={cn("size-3.5 text-red-emphasis")} />
                          </Button>
                        </div>
                      ) : null}
                    </div>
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
          if (!nextOpen) setDeleteTarget(null)
        }}
        variant="destructive"
        overlayZIndex="drawer"
        title={
          deleteTarget
            ? `Delete "${deleteTarget.title}"?`
            : "Delete FAQ rule?"
        }
        description="This removes the automated keyword reply rule from this store."
        confirmText="Delete rule"
        onConfirm={handleConfirmDelete}
      />
    </>
  )
}
