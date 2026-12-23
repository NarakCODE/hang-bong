"use client"

import * as React from "react"
import {
  BOT_FLOW_TEMPLATES,
  type BotFlowTemplate,
  type BusinessType,
  type KeywordMatchType,
  type KeywordRule,
} from "@hangbong/contracts"
import {
  RiAddLine,
  RiCupLine,
  RiDeleteBinLine,
  RiMacbookLine,
  RiShoppingBag3Line,
  RiSparklingLine,
  RiStore2Line,
  RiWallet3Line,
  type RemixiconComponentType,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Input } from "@workspace/ui/components/base/input/input"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import { toast } from "@/lib/toast"
import { useApplyBotFlowTemplate, useUpdateGrowthSettings } from "@/hooks"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

const MATCH_TYPE_LABELS: Record<KeywordMatchType, { en: string; km: string }> =
  {
    contains: { en: "Contains", km: "មានពាក្យ" },
    exact: { en: "Exact match", km: "ត្រូវគ្នាទាំងស្រុង" },
    regex: { en: "Regex pattern", km: "លំនាំ Regex" },
  }

const TEMPLATE_ICONS: Partial<Record<BusinessType, RemixiconComponentType>> = {
  food_beverage: RiCupLine,
  clothing_fashion: RiShoppingBag3Line,
  beauty_skincare: RiSparklingLine,
  electronics_gadgets: RiMacbookLine,
  digital_goods: RiWallet3Line,
}

export function GrowthRulesPanel({
  storeId,
  savedRules,
  canEdit,
  isKm = false,
}: {
  storeId: string
  /** Loaded rules. Every save sends the whole list, so never pass a default. */
  savedRules: KeywordRule[]
  canEdit: boolean
  isKm?: boolean
}) {
  const updateGrowth = useUpdateGrowthSettings(storeId)
  const applyTemplate = useApplyBotFlowTemplate(storeId)

  const [rules, setRules] = React.useState<KeywordRule[]>(savedRules)
  const [newKeywords, setNewKeywords] = React.useState("")
  const [newReply, setNewReply] = React.useState("")
  const [keywordsError, setKeywordsError] = React.useState<string | null>(null)
  const [replyError, setReplyError] = React.useState<string | null>(null)
  const [newMatchType, setNewMatchType] =
    React.useState<KeywordMatchType>("contains")
  const [newAttachButton, setNewAttachButton] = React.useState(true)
  const [templateConfirm, setTemplateConfirm] =
    React.useState<BotFlowTemplate | null>(null)
  const [applyingTemplateId, setApplyingTemplateId] = React.useState<
    string | null
  >(null)
  const [deleteRuleId, setDeleteRuleId] = React.useState<string | null>(null)
  const keywordsInputRef = React.useRef<HTMLInputElement | null>(null)
  const replyInputRef = React.useRef<HTMLTextAreaElement | null>(null)

  const [prevSavedRules, setPrevSavedRules] = React.useState(savedRules)
  if (savedRules !== prevSavedRules) {
    setPrevSavedRules(savedRules)
    setRules(savedRules)
  }

  const saveRules = async (nextRules: KeywordRule[], notice: string) => {
    const res = await updateGrowth.mutate({ keywordRules: nextRules })
    if (!res.ok) {
      toast.warning(res.message)
      return false
    }
    setRules(res.data.keywordRules)
    toast.success(notice)
    return true
  }

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsedKeywords = newKeywords
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    let nextKeywordsError: string | null = null
    if (parsedKeywords.length === 0) {
      nextKeywordsError = isKm
        ? "សូមបញ្ចូលពាក្យគន្លឹះយ៉ាងហោចណាស់ 1"
        : "Enter at least one keyword separated by commas"
    } else if (parsedKeywords.length > 20) {
      nextKeywordsError = isKm
        ? "អនុញ្ញាតពាក្យគន្លឹះអតិបរមា 20 ប៉ុណ្ណោះ"
        : "Use at most 20 keywords per rule"
    } else if (newMatchType === "regex") {
      for (const pattern of parsedKeywords) {
        try {
          new RegExp(pattern)
        } catch {
          nextKeywordsError = isKm
            ? `លំនាំ Regex មិនត្រឹមត្រូវ៖ ${pattern}`
            : `Fix invalid regex pattern: ${pattern}`
          break
        }
      }
    }

    const nextReplyError = !newReply.trim()
      ? isKm
        ? "សូមបញ្ចូលសារឆ្លើយតបស្វ័យប្រវត្តិ"
        : "Enter an auto-reply message"
      : null

    setKeywordsError(nextKeywordsError)
    setReplyError(nextReplyError)

    if (nextKeywordsError) {
      keywordsInputRef.current?.focus()
      return
    }
    if (nextReplyError) {
      replyInputRef.current?.focus()
      return
    }

    const created: KeywordRule = {
      id: `kw-${Date.now()}`,
      enabled: true,
      matchType: newMatchType,
      keywords: parsedKeywords,
      replyText: newReply.trim(),
      productId: null,
      attachStorefrontButton: newAttachButton,
    }
    const ok = await saveRules(
      [...rules, created],
      isKm ? "បានបន្ថែមច្បាប់ពាក្យគន្លឹះ" : "Keyword rule added"
    )
    if (ok) {
      setNewKeywords("")
      setNewReply("")
      setKeywordsError(null)
      setReplyError(null)
    }
  }

  const handleApplyTemplate = async () => {
    if (!templateConfirm) return
    const target = templateConfirm
    setApplyingTemplateId(target.id)
    try {
      const res = await applyTemplate.mutate({
        templateId: target.id,
        overwriteRules: false,
        updateWelcomeMessage: true,
      })
      setTemplateConfirm(null)
      if (!res.ok) {
        toast.warning(res.message)
        return
      }
      setRules(res.data.keywordRules)
      toast.success(
        isKm
          ? `បានប្រើគំរូចាប់ផ្តើម ${target.nameKm}`
          : `Applied ${target.name} starter pack`,
        {
          description: isKm
            ? "សារស្វាគមន៍ និងច្បាប់ឆ្លើយតបតាមពាក្យគន្លឹះកំពុងដំណើរការ។"
            : "Welcome message and keyword auto-replies are active.",
        }
      )
    } finally {
      setApplyingTemplateId(null)
    }
  }

  const deleteTargetRule = deleteRuleId
    ? rules.find((rule) => rule.id === deleteRuleId)
    : undefined
  const deleteTargetKeywords =
    deleteTargetRule?.keywords.slice(0, 3).join(", ") ?? ""
  const formatRuleCount = (count: number) =>
    isKm
      ? `${count} ច្បាប់`
      : `${count} ${new Intl.PluralRules("en-US").select(count) === "one" ? "rule" : "rules"}`

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-5">
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5 text-start">
            <h2
              className={cx(
                "text-body-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "បន្ថែមច្បាប់ពាក្យគន្លឹះ" : "Add keyword rule"}
            </h2>
            <p
              className={cx(
                "text-body-2-regular text-text-secondary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm
                ? "ផ្ញើចម្លើយភ្លាមៗ នៅពេលសារអតិថិជនត្រូវនឹងពាក្យខាងក្រោម (មុន AI)។"
                : "Send an instant reply before AI when a customer message matches."}
            </p>
          </div>
          <form
            onSubmit={(e) => void handleAddRule(e)}
            noValidate
            className="flex flex-col gap-4 rounded-2xl bg-background-secondary-default p-4"
          >
            <Input
              ref={keywordsInputRef}
              label={isKm ? "ពាក្យគន្លឹះ" : "Trigger words"}
              placeholder="size, fit, ទំហំ, measurement"
              hint={
                isKm
                  ? "បំបែកពាក្យ ឬឃ្លាច្រើនដោយសញ្ញាក្បៀស (អតិបរមា 20)"
                  : "Separate multiple words or phrases with commas (up to 20)"
              }
              errorMessage={keywordsError ?? undefined}
              value={newKeywords}
              onChange={(value) => {
                setNewKeywords(value)
                if (keywordsError) setKeywordsError(null)
              }}
              isInvalid={Boolean(keywordsError)}
              validationBehavior="aria"
            />
            <Select
              label={isKm ? "របៀបផ្គូផ្គង" : "Match mode"}
              triggerClassName="w-full"
              popoverClassName="w-(--trigger-width)"
              selectedKey={newMatchType}
              onSelectionChange={(key) => {
                const next = String(key)
                setNewMatchType(next as KeywordMatchType)
              }}
            >
              <SelectItem
                id="contains"
                textValue={
                  isKm
                    ? MATCH_TYPE_LABELS.contains.km
                    : MATCH_TYPE_LABELS.contains.en
                }
              >
                {isKm
                  ? MATCH_TYPE_LABELS.contains.km
                  : MATCH_TYPE_LABELS.contains.en}
              </SelectItem>
              <SelectItem
                id="exact"
                textValue={
                  isKm ? MATCH_TYPE_LABELS.exact.km : MATCH_TYPE_LABELS.exact.en
                }
              >
                {isKm ? MATCH_TYPE_LABELS.exact.km : MATCH_TYPE_LABELS.exact.en}
              </SelectItem>
              <SelectItem
                id="regex"
                textValue={
                  isKm ? MATCH_TYPE_LABELS.regex.km : MATCH_TYPE_LABELS.regex.en
                }
              >
                {isKm ? MATCH_TYPE_LABELS.regex.km : MATCH_TYPE_LABELS.regex.en}
              </SelectItem>
            </Select>

            <Textarea
              ref={replyInputRef}
              label={isKm ? "សារឆ្លើយតបស្វ័យប្រវត្តិ" : "Auto-reply message"}
              rows={2}
              placeholder={
                isKm
                  ? "មានទំហំ S–L។ សូមចុចប៊ូតុង បើកហាង ខាងក្រោមដើម្បីជ្រើសរើសទំហំ។"
                  : "Sizes run S–L. Tap Open shop below to pick your size."
              }
              value={newReply}
              onChange={(value) => {
                setNewReply(value)
                if (replyError) setReplyError(null)
              }}
              isInvalid={Boolean(replyError)}
              validationBehavior="aria"
              hint={replyError}
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Switch
                isSelected={newAttachButton}
                onChange={setNewAttachButton}
              >
                {isKm ? 'ភ្ជាប់ប៊ូតុង "បើកហាង"' : 'Include "Open shop" button'}
              </Switch>
              <LoadingButton
                size="small"
                leadingIcon={RiAddLine}
                isLoading={updateGrowth.pending}
                type="submit"
                disabled={!canEdit}
              >
                {isKm ? "បន្ថែមច្បាប់" : "Add rule"}
              </LoadingButton>
            </div>
          </form>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3
              className={cx(
                "text-body-medium text-text-primary",
                isKm && "leading-relaxed"
              )}
            >
              {isKm ? "ច្បាប់សកម្ម" : "Active rules"}
            </h3>
            <Chip variant="caption" color="neutral" className="tabular-nums">
              {formatRuleCount(rules.length)}
            </Chip>
          </div>

          {rules.length === 0 ? (
            <div className="rounded-2xl bg-background-secondary-default p-4">
              <EmptyState
                size="inline"
                title={isKm ? "មិនទាន់មានច្បាប់ពាក្យគន្លឹះទេ" : "No keyword rules yet"}
                description={
                  isKm
                    ? "បន្ថែមច្បាប់ខាងលើ ឬជ្រើសគំរូចាប់ផ្តើមខាងក្រោម។"
                    : "Add one above or apply a starter pack below."
                }
              />
            </div>
          ) : (
            <div className="divide-y divide-separator-border overflow-hidden rounded-2xl bg-background-secondary-default px-4">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-start justify-between gap-3 py-3.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Chip variant="bold" color="blue">
                        {isKm
                          ? MATCH_TYPE_LABELS[rule.matchType].km
                          : MATCH_TYPE_LABELS[rule.matchType].en}
                      </Chip>
                      {rule.keywords.map((kw, i) => (
                        <Chip
                          variant="caption"
                          color="neutral"
                          key={`${kw}-${i}`}
                        >
                          {kw}
                        </Chip>
                      ))}
                    </div>
                    <p
                      className={cx(
                        "text-body-regular wrap-break-word text-text-primary",
                        isKm && "leading-relaxed",
                        !rule.enabled && "text-text-tertiary"
                      )}
                    >
                      {rule.replyText}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 pt-0.5">
                    <Switch
                      aria-label={
                        isKm
                          ? `បើកច្បាប់ឆ្លើយតបសម្រាប់ ${rule.keywords.join(", ")}`
                          : `Enable auto-reply rule for ${rule.keywords.join(", ")}`
                      }
                      isSelected={rule.enabled}
                      isDisabled={!canEdit}
                      onChange={(checked) => {
                        const updated = rules.map((r) =>
                          r.id === rule.id ? { ...r, enabled: checked } : r
                        )
                        void saveRules(
                          updated,
                          checked
                            ? isKm
                              ? "បានបើកច្បាប់"
                              : "Rule enabled"
                            : isKm
                              ? "បានផ្អាកច្បាប់"
                              : "Rule paused"
                        )
                      }}
                    />
                    <IconButton
                      icon={RiDeleteBinLine}
                      type="button"
                      disabled={!canEdit}
                      aria-label={
                        isKm
                          ? `លុបច្បាប់សម្រាប់ ${rule.keywords.join(", ")}`
                          : `Delete rule for ${rule.keywords.join(", ")}`
                      }
                      onClick={() => setDeleteRuleId(rule.id)}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-col gap-0.5 text-start">
          <h2
            className={cx(
              "text-body-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "គំរូលំហូរចាប់ផ្តើម" : "Starter flow templates"}
          </h2>
          <p
            className={cx(
              "text-body-2-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm
              ? "សារស្វាគមន៍ និងចម្លើយពាក្យគន្លឹះជាភាសាខ្មែរ និងអង់គ្លេសដែលរៀបចំរួច។"
              : "Ready-made welcome messages and bilingual auto-replies for your store type."}
          </p>
        </div>
        <div className="divide-y divide-separator-border overflow-hidden rounded-2xl bg-background-secondary-default">
          {BOT_FLOW_TEMPLATES.map((tpl) => {
            const TemplateIcon =
              TEMPLATE_ICONS[tpl.businessType] ?? RiStore2Line
            return (
              <div
                key={tpl.id}
                className="flex items-start gap-3 p-3.5 transition-colors duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background-tertiary-default/50"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-background-full text-foreground-icon-secondary">
                  <TemplateIcon aria-hidden="true" className="size-4.5" />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1 text-start">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3
                      className={cx(
                        "min-w-0 text-body-medium wrap-break-word text-text-primary",
                        isKm && "leading-relaxed"
                      )}
                    >
                      {isKm ? tpl.nameKm : tpl.name}
                    </h3>
                    <Chip
                      variant="caption"
                      color="neutral"
                      className="tabular-nums"
                    >
                      {formatRuleCount(tpl.keywordRules.length)}
                    </Chip>
                  </div>
                  <p
                    className={cx(
                      "min-w-0 text-body-2-regular wrap-break-word text-text-secondary",
                      isKm && "leading-relaxed"
                    )}
                  >
                    {tpl.summary}
                  </p>
                </div>
                <LoadingButton
                  variant="secondary"
                  size="small"
                  isLoading={applyingTemplateId === tpl.id}
                  type="button"
                  disabled={
                    !canEdit ||
                    (applyTemplate.pending && applyingTemplateId !== tpl.id)
                  }
                  onClick={() => setTemplateConfirm(tpl)}
                  className="shrink-0"
                >
                  {isKm ? "ប្រើគំរូ" : "Apply"}
                </LoadingButton>
              </div>
            )
          })}
        </div>
      </section>

      <ConfirmModal
        isOpen={Boolean(templateConfirm)}
        onOpenChange={(open) => {
          if (!open) setTemplateConfirm(null)
        }}
        title={
          isKm
            ? `ប្រើគំរូចាប់ផ្តើម ${templateConfirm?.nameKm ?? ""}?`
            : `Apply ${templateConfirm?.name ?? ""} starter pack?`
        }
        description={
          isKm
            ? `ធ្វើបច្ចុប្បន្នភាពសារស្វាគមន៍ និងបន្ថែមច្បាប់ឆ្លើយតបចាប់ផ្តើម ${templateConfirm?.keywordRules.length ?? 0}។ ច្បាប់ដែលមានស្រាប់របស់អ្នកនឹងរក្សាទុកដដែល។`
            : `Updates your welcome message and adds ${templateConfirm?.keywordRules.length ?? 0} starter reply rules. Your existing rules stay untouched.`
        }
        confirmLabel={isKm ? "ប្រើគំរូចាប់ផ្តើម" : "Apply starter"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={applyTemplate.pending}
        onConfirm={() => void handleApplyTemplate()}
      />

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(deleteRuleId)}
        onOpenChange={(open) => {
          if (!open) setDeleteRuleId(null)
        }}
        title={
          deleteTargetKeywords
            ? isKm
              ? `លុបច្បាប់សម្រាប់ "${deleteTargetKeywords}"?`
              : `Delete rule for "${deleteTargetKeywords}"?`
            : isKm
              ? "លុបច្បាប់ពាក្យគន្លឹះ?"
              : "Delete keyword rule?"
        }
        description={
          isKm
            ? "សារអតិថិជនដែលមានពាក្យទាំងនេះនឹងប្រើចម្លើយ bot ទូទៅ ឬ AI ជំនួសវិញ។ សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។"
            : "Future customer messages with these keywords will go to your standard bot reply or AI instead. You can't undo this."
        }
        confirmLabel={isKm ? "លុបច្បាប់" : "Delete rule"}
        cancelLabel={isKm ? "បោះបង់" : "Cancel"}
        isLoading={updateGrowth.pending}
        onConfirm={() => {
          if (!deleteRuleId) return
          const target = deleteRuleId
          setDeleteRuleId(null)
          void saveRules(
            rules.filter((r) => r.id !== target),
            isKm ? "បានលុបច្បាប់ពាក្យគន្លឹះ" : "Keyword rule deleted"
          )
        }}
      />
    </div>
  )
}
