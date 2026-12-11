"use client"

import * as React from "react"
import {
  BOT_FLOW_TEMPLATES,
  type BotFlowTemplate,
  type KeywordMatchType,
  type KeywordRule,
} from "@hangbong/contracts"
import { PlusIcon, SparklesIcon, Trash2Icon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  useApplyBotFlowTemplate,
  useGrowthSettings,
  useUpdateGrowthSettings,
} from "@/hooks"

export function GrowthRulesPanel() {
  const { activeStore } = useHangBong()
  const settingsQuery = useGrowthSettings(activeStore.id)
  const updateGrowth = useUpdateGrowthSettings(activeStore.id)
  const applyTemplate = useApplyBotFlowTemplate(activeStore.id)

  const [rules, setRules] = React.useState<KeywordRule[]>([])
  const [newKeywords, setNewKeywords] = React.useState("")
  const [newReply, setNewReply] = React.useState("")
  const [newMatchType, setNewMatchType] =
    React.useState<KeywordMatchType>("contains")
  const [newAttachButton, setNewAttachButton] = React.useState(true)
  const [templateConfirm, setTemplateConfirm] =
    React.useState<BotFlowTemplate | null>(null)
  const [deleteRuleId, setDeleteRuleId] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (settingsQuery.data?.keywordRules) {
      setRules(settingsQuery.data.keywordRules)
    }
  }, [settingsQuery.data])

  const saveRules = async (nextRules: KeywordRule[], notice: string) => {
    const res = await updateGrowth.mutate({ keywordRules: nextRules })
    if (!res.ok) {
      toast.warning({ heading: res.message })
      return false
    }
    setRules(res.data.keywordRules)
    toast.success({ heading: notice })
    return true
  }

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault()
    const parsedKeywords = newKeywords
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
    if (parsedKeywords.length === 0 || !newReply.trim()) return

    const created: KeywordRule = {
      id: `kw-${Date.now()}`,
      enabled: true,
      matchType: newMatchType,
      keywords: parsedKeywords.slice(0, 20),
      replyText: newReply.trim(),
      productId: null,
      attachStorefrontButton: newAttachButton,
    }
    const ok = await saveRules([...rules, created], "Keyword rule added")
    if (ok) {
      setNewKeywords("")
      setNewReply("")
    }
  }

  const handleApplyTemplate = async () => {
    if (!templateConfirm) return
    const res = await applyTemplate.mutate({
      templateId: templateConfirm.id,
      overwriteRules: false,
      updateWelcomeMessage: true,
    })
    setTemplateConfirm(null)
    if (!res.ok) {
      toast.warning({ heading: res.message })
      return
    }
    setRules(res.data.keywordRules)
    toast.success({
      heading: `Applied ${templateConfirm.name} starter pack`,
      description: "Welcome message and keyword auto-replies are active.",
    })
  }

  return (
    <div className="space-y-5">
      <Card padding="md" className="border border-border-gray bg-bg-primary shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-body-regular-medium text-text-primary">
            <SparklesIcon className="size-4 text-text-secondary" aria-hidden="true" />
            Starter flow templates
          </CardTitle>
          <CardDescription>
            Load proven welcome messages and Khmer/English auto-reply rules tailored to your business vertical.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {BOT_FLOW_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border-gray bg-bg-secondary/40 p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-body-small-medium text-text-primary">
                      {tpl.name}
                    </span>
                    <Badge
                      title={`${tpl.keywordRules.length} rules`}
                      type="gray"
                      size="micro"
                    />
                  </div>
                  <p className="text-body-mini-regular text-text-secondary">
                    {tpl.summary}
                  </p>
                </div>
                <Button
                  type="button"
                  mode="secondary"
                  loading={{ isLoading: applyTemplate.pending }}
                  onClick={() => setTemplateConfirm(tpl)}
                >
                  Apply starter pack
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card padding="md" className="border border-border-gray bg-bg-primary shadow-none">
        <CardHeader>
          <CardTitle className="text-body-regular-medium text-text-primary">
            Keyword auto-replies
          </CardTitle>
          <CardDescription>
            Instant zero-cost bot replies when a buyer types matching keywords (evaluated before AI auto-reply).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-3">
          <form
            onSubmit={(e) => void handleAddRule(e)}
            className="space-y-3 rounded-lg border border-border-gray bg-bg-secondary/40 p-4"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="md:col-span-2">
                <Input
                  label="Keywords (comma separated)"
                  placeholder="size, fit, ទំហំ, measurement"
                  value={newKeywords}
                  onChange={(e) => setNewKeywords(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-body-mini-medium text-text-secondary">
                  Match mode
                </span>
                <Dropdown.Root>
                  <Dropdown.Trigger buttonWithChevron>
                    {newMatchType === "contains"
                      ? "Contains"
                      : newMatchType === "exact"
                        ? "Exact match"
                        : "Regex pattern"}
                  </Dropdown.Trigger>
                  <Dropdown.Content>
                    <Dropdown.Item onSelect={() => setNewMatchType("contains")}>
                      Contains
                    </Dropdown.Item>
                    <Dropdown.Item onSelect={() => setNewMatchType("exact")}>
                      Exact match
                    </Dropdown.Item>
                    <Dropdown.Item onSelect={() => setNewMatchType("regex")}>
                      Regex pattern
                    </Dropdown.Item>
                  </Dropdown.Content>
                </Dropdown.Root>
              </div>
            </div>

            <Textarea
              label="Auto-reply message"
              rows={2}
              placeholder="Write the automatic response sent to buyers..."
              value={newReply}
              onChange={(e) => setNewReply(e.target.value)}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-body-small-regular text-text-secondary">
                <Switch
                  checked={newAttachButton}
                  onCheckedChange={setNewAttachButton}
                />
                <span>Attach &ldquo;Open Shop&rdquo; Mini App button</span>
              </label>
              <Button
                type="submit"
                mode="primary"
                loading={{ isLoading: updateGrowth.pending }}
                disabled={!newKeywords.trim() || !newReply.trim()}
                iconStart={<PlusIcon className="size-4" aria-hidden="true" />}
              >
                Add rule
              </Button>
            </div>
          </form>

          {rules.length === 0 ? (
            <p className="text-body-small-regular text-text-secondary">
              No keyword auto-reply rules yet. Add one above or apply an industry starter pack.
            </p>
          ) : (
            <div className="divide-y divide-border-gray rounded-lg border border-border-gray">
              {rules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        title={rule.matchType}
                        type="blue"
                        size="micro"
                      />
                      {rule.keywords.map((kw, i) => (
                        <Badge key={`${kw}-${i}`} title={kw} type="gray" size="micro" />
                      ))}
                    </div>
                    <p className="text-body-small-regular text-text-primary">
                      {rule.replyText}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Switch
                      checked={rule.enabled}
                      onCheckedChange={(checked) => {
                        const updated = rules.map((r) =>
                          r.id === rule.id ? { ...r, enabled: checked } : r
                        )
                        void saveRules(
                          updated,
                          checked ? "Rule enabled" : "Rule paused"
                        )
                      }}
                    />
                    <Button
                      type="button"
                      mode="ghost"
                      aria-label="Delete rule"
                      onClick={() => setDeleteRuleId(rule.id)}
                      iconStart={<Trash2Icon className="size-4" aria-hidden="true" />}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={Boolean(templateConfirm)}
        onOpenChange={(open) => {
          if (!open) setTemplateConfirm(null)
        }}
        title={`Apply ${templateConfirm?.name ?? ""} starter pack?`}
        description="This updates your bot welcome message and adds the starter keyword auto-reply rules without erasing custom rules."
        confirmText="Apply pack"
        cancelText="Cancel"
        isLoading={applyTemplate.pending}
        onConfirm={() => void handleApplyTemplate()}
      />

      <ConfirmDialog
        open={Boolean(deleteRuleId)}
        onOpenChange={(open) => {
          if (!open) setDeleteRuleId(null)
        }}
        title="Delete keyword rule?"
        description="Customers typing these keywords will fall through to standard bot or AI handling."
        confirmText="Delete rule"
        cancelText="Keep"
        isLoading={updateGrowth.pending}
        onConfirm={() => {
          if (!deleteRuleId) return
          const target = deleteRuleId
          setDeleteRuleId(null)
          void saveRules(
            rules.filter((r) => r.id !== target),
            "Keyword rule deleted"
          )
        }}
      />
    </div>
  )
}
