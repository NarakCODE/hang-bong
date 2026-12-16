"use client"

import * as React from "react"
import type {
  AdminCountryAccessPolicyDto,
  AdminGeoVerificationTokenResultDto,
  CountryAccessMode,
} from "@hangbong/contracts"
import { CopyIcon, XIcon } from "lucide-react"
import { HugeiconsIcon } from "@hugeicons/react"
import { RepeatIcon } from "@hugeicons/core-free-icons"

import { Badge, type BadgeType } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@workspace/ui/components/ui/card"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Tag } from "@workspace/ui/components/ui/pill-tag"
import { RadioGroup, RadioGroupItem } from "@workspace/ui/components/ui/radio-group"
import {
  Skeleton,
  SkeletonGroup,
  SkeletonText,
} from "@workspace/ui/components/ui/skeleton"
import { toast } from "@workspace/ui/components/ui/toast"
import { useAdmin } from "@/components/admin/admin-provider"
import { runServerAction, useAdminCountryAccess } from "@/hooks"
import {
  issueAdminGeoVerificationToken,
  resetAdminCountryAccess,
  updateAdminCountryAccess,
} from "@/lib/api/admin"
import { hasPlatformPermission } from "@/lib/admin-types"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { createAdminScope } from "@/lib/query/scope"

const TTL_OPTIONS = [
  { value: "900", label: "15 min" },
  { value: "3600", label: "1 hour" },
  { value: "21600", label: "6 hours" },
  { value: "86400", label: "24 hours" },
] as const

function modeBadgeType(mode: CountryAccessMode): BadgeType {
  switch (mode) {
    case "enforce":
      return "green"
    case "monitor":
      return "amber"
    default:
      return "gray"
  }
}

function formatModeLabel(mode: CountryAccessMode): string {
  if (mode === "enforce") return "Enforce"
  if (mode === "monitor") return "Monitor"
  return "Off"
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Using env defaults"
  const parsed = new Date(iso)
  if (Number.isNaN(parsed.getTime())) return iso
  return parsed.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

function PolicyOverrideForm({
  policy,
  onUpdated,
}: {
  policy: AdminCountryAccessPolicyDto
  onUpdated: () => Promise<void>
}) {
  const initialAllowAll = policy.config.allowedCountries.includes("*")
  const initialCodes = policy.config.allowedCountries.filter(
    (code) => code !== "*"
  )

  const [mode, setMode] = React.useState<CountryAccessMode>(policy.config.mode)
  const [allowAll, setAllowAll] = React.useState(initialAllowAll)
  const [countryCodes, setCountryCodes] = React.useState<string[]>(initialCodes)
  const [codeInput, setCodeInput] = React.useState("")
  const [codeError, setCodeError] = React.useState<string | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [resetConfirmOpen, setResetConfirmOpen] = React.useState(false)
  const [resetting, setResetting] = React.useState(false)

  const handleAddCode = () => {
    const normalized = codeInput.trim().toUpperCase()
    if (!/^[A-Z]{2}$/.test(normalized)) {
      setCodeError("Enter a 2-letter ISO country code (for example KH).")
      return
    }
    if (countryCodes.includes(normalized)) {
      setCodeError(`${normalized} is already in the allowed list.`)
      return
    }
    setCodeError(null)
    setCountryCodes((prev) => [...prev, normalized])
    setCodeInput("")
  }

  const handleRemoveCode = (code: string) => {
    setCountryCodes((prev) => prev.filter((item) => item !== code))
    setCodeError(null)
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving || resetting) return
    const allowedCountries = allowAll ? ["*"] : countryCodes
    if (allowedCountries.length === 0) {
      setCodeError("Add at least one 2-letter country code or enable all countries.")
      return
    }
    setCodeError(null)
    setSaving(true)
    try {
      const result = await runServerAction(() =>
        updateAdminCountryAccess({ mode, allowedCountries })
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      await onUpdated()
      toast.success({
        heading: "Country access override saved",
        description: `Mode set to ${formatModeLabel(result.data.config.mode)}.`,
      })
    } finally {
      setSaving(false)
    }
  }

  const handleReset = async () => {
    if (resetting || saving) return
    setResetting(true)
    try {
      const result = await runServerAction(() => resetAdminCountryAccess())
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setResetConfirmOpen(false)
      await onUpdated()
      toast.success({
        heading: "Policy reset to env defaults",
        description: `Reverted to ${formatModeLabel(result.data.config.mode)}.`,
      })
    } finally {
      setResetting(false)
    }
  }

  return (
    <>
      <Card
        padding="md"
        className="border border-border-gray bg-bg-primary shadow-none"
      >
        <CardHeader>
          <CardTitle className="text-body-regular-medium text-text-primary">
            Runtime policy override
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <form onSubmit={handleSave} className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-body-small-medium text-text-primary">
                Enforcement mode
              </span>
              <RadioGroup
                orientation="horizontal"
                value={mode}
                onValueChange={(next) => setMode(next as CountryAccessMode)}
                aria-label="Geo-access enforcement mode"
                className="flex flex-wrap gap-4"
              >
                <RadioGroupItem value="off">Off</RadioGroupItem>
                <RadioGroupItem value="monitor">Monitor</RadioGroupItem>
                <RadioGroupItem value="enforce">Enforce</RadioGroupItem>
              </RadioGroup>
            </div>

            <div className="flex flex-col gap-3 border-t border-border-gray pt-4">
              <span className="text-body-small-medium text-text-primary">
                Allowed ISO countries
              </span>

              <Checkbox
                disablePadding
                checked={allowAll}
                onCheckedChange={(checked) => {
                  setAllowAll(checked === true)
                  setCodeError(null)
                }}
              >
                Allow all countries (*)
              </Checkbox>

              {!allowAll ? (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {countryCodes.length === 0 ? (
                      <span className="text-body-mini-regular text-text-tertiary">
                        No country codes added yet.
                      </span>
                    ) : (
                      countryCodes.map((code) => (
                        <Tag
                          key={code}
                          className="gap-1 border border-border-gray bg-bg-secondary font-mono text-body-mini-medium text-text-primary"
                        >
                          <span>{code}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${code}`}
                            onClick={() => handleRemoveCode(code)}
                            className="inline-flex cursor-pointer items-center justify-center rounded-full text-text-tertiary hover:text-text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          >
                            <XIcon aria-hidden="true" className="size-3" />
                          </button>
                        </Tag>
                      ))
                    )}
                  </div>

                  <div className="flex flex-wrap items-start gap-2">
                    <div className="w-40">
                      <Input
                        value={codeInput}
                        maxLength={2}
                        placeholder="e.g. KH"
                        aria-label="Add 2-letter ISO country code"
                        error={Boolean(codeError)}
                        errorMessage={codeError ?? undefined}
                        reserveFeedbackSpace
                        inputClassName="font-mono"
                        onChange={(event) => {
                          setCodeInput(event.target.value.toUpperCase())
                          if (codeError) setCodeError(null)
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            handleAddCode()
                          }
                        }}
                      />
                    </div>
                    <Button
                      type="button"
                      mode="secondary"
                      size="regular"
                      onClick={handleAddCode}
                    >
                      Add code
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-gray pt-4">
              {policy.config.source === "override" ? (
                <Button
                  type="button"
                  mode="ghost"
                  size="small"
                  disabled={saving || resetting}
                  onClick={() => setResetConfirmOpen(true)}
                  className="text-red-emphasis hover:bg-red-muted-fill"
                >
                  Reset to env defaults
                </Button>
              ) : (
                <span className="text-body-mini-regular text-text-tertiary">
                  Env default: {formatModeLabel(policy.config.envDefaults.mode)}{" "}
                  ({policy.config.envDefaults.allowedCountries.join(", ")})
                </span>
              )}

              <Button
                type="submit"
                mode="primary"
                size="small"
                loading={{ isLoading: saving }}
                disabled={resetting}
              >
                Save override
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={resetConfirmOpen}
        onOpenChange={(open) => {
          if (!resetting) setResetConfirmOpen(open)
        }}
        variant="destructive"
        title="Reset country access policy?"
        description="Clears the runtime override and restores the environment default mode and allowed countries."
        confirmText="Reset to env defaults"
        isLoading={resetting}
        onConfirm={() => void handleReset()}
      />
    </>
  )
}

export default function AdminCountryAccessPage() {
  const { principalId, adminRole, impersonation } = useAdmin()
  const queryClient = useAppQueryClient()
  const canManagePolicy = hasPlatformPermission(adminRole, "users:manage")

  const adminScope = React.useMemo(
    () =>
      createAdminScope({
        principalId,
        impersonationSessionId: impersonation?.id,
      }),
    [impersonation?.id, principalId]
  )

  const policyQuery = useAdminCountryAccess({
    enabled: true,
    principalId,
    impersonationSessionId: impersonation?.id,
  })

  const [tokenCountryCode, setTokenCountryCode] = React.useState("")
  const [tokenCountryError, setTokenCountryError] = React.useState<
    string | null
  >(null)
  const [ttlSeconds, setTtlSeconds] = React.useState("900")
  const [tokenNote, setTokenNote] = React.useState("")
  const [issuingToken, setIssuingToken] = React.useState(false)
  const [issuedToken, setIssuedToken] =
    React.useState<AdminGeoVerificationTokenResultDto | null>(null)

  const invalidatePolicyQueries = async () => {
    if (!principalId) return
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.adminCountryAccess(adminScope),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.adminOverview(adminScope),
      }),
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.adminScope(adminScope), "audit-logs"],
      }),
    ])
  }

  const handleIssueToken = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canManagePolicy || issuingToken) return
    const trimmedCode = tokenCountryCode.trim().toUpperCase()
    if (trimmedCode && !/^[A-Z]{2}$/.test(trimmedCode)) {
      setTokenCountryError("Country code must be 2 letters (for example KH).")
      return
    }
    setTokenCountryError(null)
    setIssuingToken(true)
    try {
      const result = await runServerAction(() =>
        issueAdminGeoVerificationToken({
          countryCode: trimmedCode || undefined,
          ttlSeconds: Number(ttlSeconds) || 900,
          note: tokenNote.trim() || undefined,
        })
      )
      if (!result.ok) {
        toast.warning({ heading: result.message })
        return
      }
      setIssuedToken(result.data)
      setTokenNote("")
      if (principalId) {
        void queryClient.invalidateQueries({
          queryKey: [...queryKeys.adminScope(adminScope), "audit-logs"],
        })
      }
      toast.success({
        heading: "Geo verification token issued",
        description: "Copy the token now — it is only shown once.",
      })
    } finally {
      setIssuingToken(false)
    }
  }

  const handleCopyToken = async () => {
    if (!issuedToken?.token) return
    try {
      await navigator.clipboard.writeText(issuedToken.token)
      toast.success({ heading: "Token copied to clipboard" })
    } catch {
      toast.warning({ heading: "Could not access clipboard" })
    }
  }

  const policy = policyQuery.data ?? null
  const activeTtlLabel =
    TTL_OPTIONS.find((item) => item.value === ttlSeconds)?.label ?? "15 min"

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title-mini-medium text-text-primary">
          Country access policy
        </h1>
        <Button
          type="button"
          mode="ghost"
          size="small"
          iconStart={
            <HugeiconsIcon
              icon={RepeatIcon}
              strokeWidth={2}
              aria-hidden="true"
            />
          }
          loading={{ isLoading: policyQuery.refreshing }}
          onClick={() => void policyQuery.refresh()}
        >
          Refresh
        </Button>
      </div>

      {policyQuery.loading ? (
        <SkeletonGroup
          label="Loading country access policy"
          className="flex flex-col gap-4"
        >
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <div className="grid gap-4 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="flex flex-col gap-1.5">
                  <SkeletonText variant="text-body-mini-regular" width="84px" />
                  <Skeleton width="96px" height="22px" className="rounded-full" />
                </div>
              ))}
            </div>
          </Card>
          <Skeleton height="200px" className="rounded-xl" />
        </SkeletonGroup>
      ) : policyQuery.error && !policy ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
          <span className="text-body-small-regular text-red-emphasis">
            {policyQuery.error.message}
          </span>
          <Button
            type="button"
            mode="secondary"
            secondarySurface="page"
            size="small"
            iconStart="refresh"
            loading={{ isLoading: policyQuery.refreshing }}
            onClick={() => void policyQuery.refresh()}
          >
            Retry
          </Button>
        </div>
      ) : !policy ? (
        <EmptyState
          size="page"
          icon="timeline"
          title="Policy unavailable"
          description="Could not load the effective country access configuration."
        />
      ) : (
        <>
          <Card
            padding="md"
            className="border border-border-gray bg-bg-primary shadow-none"
          >
            <CardHeader>
              <CardTitle className="text-body-regular-medium text-text-primary">
                Effective geo-access policy
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5 pt-4">
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Active mode
                  </dt>
                  <dd>
                    <Badge
                      title={formatModeLabel(policy.config.mode)}
                      type={modeBadgeType(policy.config.mode)}
                      size="micro"
                    />
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Policy source
                  </dt>
                  <dd>
                    <Badge
                      title={
                        policy.config.source === "override"
                          ? "Runtime override"
                          : "Env defaults"
                      }
                      type={
                        policy.config.source === "override" ? "purple" : "gray"
                      }
                      size="micro"
                    />
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Allowed countries
                  </dt>
                  <dd className="truncate font-mono text-body-small-medium text-text-primary">
                    {policy.config.allowedCountries.includes("*")
                      ? "All countries (*)"
                      : policy.config.allowedCountries.join(", ")}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-body-mini-regular text-text-tertiary">
                    Last updated
                  </dt>
                  <dd className="text-body-small-regular text-text-primary tabular-nums">
                    {formatDateTime(policy.config.updatedAt)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2.5 border-t border-border-gray pt-4">
                <h2 className="text-body-small-medium text-text-primary">
                  Registered market capabilities
                </h2>

                {policy.markets.length === 0 ? (
                  <EmptyState
                    size="inline"
                    icon="shopping"
                    title="No markets registered"
                    description="Supported market capabilities appear here."
                  />
                ) : (
                  <>
                    <div className="flex flex-col divide-y divide-border-gray sm:hidden">
                      {policy.markets.map((market) => (
                        <div
                          key={market.countryCode}
                          className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-body-small-medium text-text-primary">
                              {market.name} ({market.countryCode})
                            </span>
                            <Badge
                              title={
                                market.signupEnabled ? "Enabled" : "Disabled"
                              }
                              type={market.signupEnabled ? "green" : "gray"}
                              size="micro"
                            />
                          </div>
                          <span className="text-body-mini-regular text-text-secondary">
                            Default {market.defaultCurrency} ·{" "}
                            {market.supportedCurrencies.join(", ")}
                          </span>
                          <span className="truncate font-mono text-body-micro-regular text-text-tertiary">
                            {market.supportedPaymentRails.join(", ")}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div
                      tabIndex={0}
                      role="region"
                      aria-label="Market capabilities table"
                      className="hidden overflow-x-auto focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:block"
                    >
                      <table className="w-full min-w-160 table-fixed border-collapse text-start">
                        <colgroup>
                          <col className="w-40" />
                          <col className="w-28" />
                          <col className="w-32" />
                          <col className="w-56" />
                          <col className="w-28" />
                        </colgroup>
                        <thead>
                          <tr className="border-b border-border-gray text-body-mini-medium text-text-secondary">
                            <th className="px-3 py-2 font-medium">Market</th>
                            <th className="px-3 py-2 font-medium">Default</th>
                            <th className="px-3 py-2 font-medium">
                              Currencies
                            </th>
                            <th className="px-3 py-2 font-medium">
                              Payment rails
                            </th>
                            <th className="px-3 py-2 text-end font-medium">
                              Signups
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border-gray">
                          {policy.markets.map((market) => (
                            <tr
                              key={market.countryCode}
                              className="transition-none hover:bg-brand-tint-subtle"
                            >
                              <td className="px-3 py-2.5">
                                <span className="block truncate text-body-small-medium text-text-primary">
                                  {market.name}{" "}
                                  <span className="font-mono text-body-mini-regular text-text-tertiary">
                                    {market.countryCode}
                                  </span>
                                </span>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-body-mini-medium text-text-primary">
                                {market.defaultCurrency}
                              </td>
                              <td className="px-3 py-2.5">
                                <span className="block truncate font-mono text-body-mini-regular text-text-secondary">
                                  {market.supportedCurrencies.join(", ")}
                                </span>
                              </td>
                              <td className="px-3 py-2.5">
                                <span
                                  title={market.supportedPaymentRails.join(", ")}
                                  className="block truncate font-mono text-body-mini-regular text-text-secondary"
                                >
                                  {market.supportedPaymentRails.join(", ")}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 text-end">
                                <Badge
                                  title={
                                    market.signupEnabled ? "Enabled" : "Disabled"
                                  }
                                  type={market.signupEnabled ? "green" : "gray"}
                                  size="micro"
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {canManagePolicy ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <PolicyOverrideForm
                key={`${policy.config.source}:${policy.config.mode}:${policy.config.allowedCountries.join(",")}:${policy.config.updatedAt ?? ""}`}
                policy={policy}
                onUpdated={invalidatePolicyQueries}
              />

              <Card
                padding="md"
                className="border border-border-gray bg-bg-primary shadow-none"
              >
                <CardHeader>
                  <CardTitle className="text-body-regular-medium text-text-primary">
                    Geo verification bypass token
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-5 pt-4">
                  <form
                    onSubmit={handleIssueToken}
                    className="flex flex-col gap-3.5"
                  >
                    <div className="grid items-start gap-3 sm:grid-cols-2">
                      <Input
                        label="Country code (optional)"
                        maxLength={2}
                        placeholder="e.g. KH"
                        value={tokenCountryCode}
                        error={Boolean(tokenCountryError)}
                        errorMessage={tokenCountryError ?? undefined}
                        reserveFeedbackSpace
                        inputClassName="font-mono"
                        onChange={(event) => {
                          setTokenCountryCode(event.target.value.toUpperCase())
                          if (tokenCountryError) setTokenCountryError(null)
                        }}
                      />

                      <div className="flex flex-col gap-1.5">
                        <span className="text-body-small-medium text-text-primary">
                          Token lifetime
                        </span>
                        <Dropdown.Root>
                          <Dropdown.Trigger
                            fullSizeAndButtonWithChevronToTheRight
                            aria-label={`${activeTtlLabel} — token lifetime`}
                            className="w-full"
                          >
                            {activeTtlLabel}
                          </Dropdown.Trigger>
                          <Dropdown.Content fullWidth align="start">
                            <Dropdown.RadioGroup
                              value={ttlSeconds}
                              onValueChange={setTtlSeconds}
                            >
                              {TTL_OPTIONS.map((option) => (
                                <Dropdown.RadioItem
                                  key={option.value}
                                  value={option.value}
                                  className="transition-none"
                                >
                                  {option.label}
                                </Dropdown.RadioItem>
                              ))}
                            </Dropdown.RadioGroup>
                          </Dropdown.Content>
                        </Dropdown.Root>
                      </div>
                    </div>

                    <Input
                      label="Note (optional)"
                      placeholder="Ticket reference or merchant onboarding verification"
                      value={tokenNote}
                      reserveFeedbackSpace
                      onChange={(event) => setTokenNote(event.target.value)}
                    />

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        mode="secondary"
                        size="small"
                        loading={{ isLoading: issuingToken }}
                      >
                        Issue bypass token
                      </Button>
                    </div>
                  </form>

                  {issuedToken ? (
                    <div className="flex flex-col gap-2.5 rounded-lg bg-bg-secondary p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-body-mini-medium text-text-primary">
                          Generated bypass token
                        </span>
                        <Button
                          type="button"
                          mode="secondary"
                          size="micro"
                          iconStart={
                            <CopyIcon aria-hidden="true" className="size-3.5" />
                          }
                          onClick={() => void handleCopyToken()}
                        >
                          Copy token
                        </Button>
                      </div>
                      <code className="block break-all font-mono text-body-mini-regular text-text-primary">
                        {issuedToken.token}
                      </code>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-body-micro-regular text-text-tertiary tabular-nums">
                        <span>
                          Country scope: {issuedToken.countryCode ?? "Any"}
                        </span>
                        <span>
                          Expires {formatDateTime(issuedToken.expiresAt)}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            </div>
          ) : (
            <div className="rounded-xl bg-bg-secondary px-4 py-3 text-body-small-regular text-text-secondary">
              Read-only view. Super admin permission is required to override
              country access policy or issue bypass tokens.
            </div>
          )}
        </>
      )}
    </div>
  )
}
