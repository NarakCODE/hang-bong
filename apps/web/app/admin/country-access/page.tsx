"use client"

import * as React from "react"
import type {
  AdminCountryAccessPolicyDto,
  AdminGeoVerificationTokenResultDto,
  CountryAccessMode,
} from "@hangbong/contracts"
import { RiCloseLine, RiFileCopyLine, RiRefreshLine } from "@remixicon/react"

import { Radio, RadioGroup } from "@workspace/ui/components/base/radio/radio"
import { Checkbox } from "@workspace/ui/components/base/checkbox/checkbox"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Input } from "@workspace/ui/components/base/input/input"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { toast } from "@/lib/toast"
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
import { chipColor, type ChipTone } from "@/lib/chip-color"

const TTL_OPTIONS = [
  { value: "900", label: "15 min" },
  { value: "3600", label: "1 hour" },
  { value: "21600", label: "6 hours" },
  { value: "86400", label: "24 hours" },
] as const

function modeChipTone(mode: CountryAccessMode): ChipTone {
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
      setCodeError(
        "Add at least one 2-letter country code or enable all countries."
      )
      return
    }
    setCodeError(null)
    setSaving(true)
    try {
      const result = await runServerAction(() =>
        updateAdminCountryAccess({ mode, allowedCountries })
      )
      if (!result.ok) {
        toast.warning(result.message)
        return
      }
      await onUpdated()
      toast.success("Country access override saved", {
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
        toast.warning(result.message)
        return
      }
      setResetConfirmOpen(false)
      await onUpdated()
      toast.success("Policy reset to env defaults", {
        description: `Reverted to ${formatModeLabel(result.data.config.mode)}.`,
      })
    } finally {
      setResetting(false)
    }
  }

  return (
    <>
      <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-headline-medium text-text-primary">
            Runtime policy override
          </h2>
        </div>
        <div className="pt-4">
          <form onSubmit={handleSave} className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <span className="text-body-medium text-text-primary">
                Enforcement mode
              </span>
              <RadioGroup
                orientation="horizontal"
                value={mode}
                aria-label="Geo-access enforcement mode"
                className="flex flex-wrap gap-4"
                onChange={(next) => setMode(next as CountryAccessMode)}
              >
                <Radio value="off">Off</Radio>
                <Radio value="monitor">Monitor</Radio>
                <Radio value="enforce">Enforce</Radio>
              </RadioGroup>
            </div>

            <div className="flex flex-col gap-3 border-t border-border-button-default pt-4">
              <span className="text-body-medium text-text-primary">
                Allowed ISO countries
              </span>

              <Checkbox
                isSelected={allowAll}
                onChange={(checked) => {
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
                      <span className="text-body-2-regular text-text-tertiary">
                        No country codes added yet.
                      </span>
                    ) : (
                      countryCodes.map((code) => (
                        <Chip
                          variant="caption"
                          color="soft"
                          key={code}
                          className="gap-1"
                        >
                          <span>{code}</span>
                          <button
                            type="button"
                            aria-label={`Remove ${code}`}
                            onClick={() => handleRemoveCode(code)}
                            className="inline-flex cursor-pointer items-center justify-center rounded-full text-text-tertiary hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none"
                          >
                            <RiCloseLine
                              aria-hidden="true"
                              className="size-3"
                            />
                          </button>
                        </Chip>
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
                        errorMessage={codeError ?? undefined}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault()
                            handleAddCode()
                          }
                        }}
                        onChange={(value) => {
                          setCodeInput(value.toUpperCase())
                          if (codeError) setCodeError(null)
                        }}
                        isInvalid={Boolean(codeError)}
                        validationBehavior="aria"
                        inputClassName="font-mono"
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="small"
                      type="button"
                      onClick={handleAddCode}
                    >
                      Add code
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-button-default pt-4">
              {policy.config.source === "override" ? (
                <Button
                  variant="secondary"
                  size="small"
                  type="button"
                  disabled={saving || resetting}
                  onClick={() => setResetConfirmOpen(true)}
                  className="text-text-error-primary hover:bg-status-rose-background"
                >
                  Reset to env defaults
                </Button>
              ) : (
                <span className="text-body-2-regular text-text-tertiary">
                  Env default: {formatModeLabel(policy.config.envDefaults.mode)}{" "}
                  ({policy.config.envDefaults.allowedCountries.join(", ")})
                </span>
              )}

              <LoadingButton
                size="small"
                isLoading={saving}
                type="submit"
                disabled={resetting}
              >
                Save override
              </LoadingButton>
            </div>
          </form>
        </div>
      </div>

      <ConfirmModal
        variant="danger"
        isOpen={resetConfirmOpen}
        onOpenChange={(open) => {
          if (!resetting) setResetConfirmOpen(open)
        }}
        title="Reset country access policy?"
        description="Clears the runtime override and restores the environment default mode and allowed countries."
        confirmLabel="Reset to env defaults"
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
        toast.warning(result.message)
        return
      }
      setIssuedToken(result.data)
      setTokenNote("")
      if (principalId) {
        void queryClient.invalidateQueries({
          queryKey: [...queryKeys.adminScope(adminScope), "audit-logs"],
        })
      }
      toast.success("Geo verification token issued", {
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
      toast.success("Token copied to clipboard")
    } catch {
      toast.warning("Could not access clipboard")
    }
  }

  const policy = policyQuery.data ?? null
  const activeTtlLabel =
    TTL_OPTIONS.find((item) => item.value === ttlSeconds)?.label ?? "15 min"

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-title-1-medium text-text-primary">
          Country access policy
        </h1>
        <LoadingButton
          variant="secondary"
          size="small"
          leadingIcon={RiRefreshLine}
          isLoading={policyQuery.refreshing}
          type="button"
          onClick={() => void policyQuery.refresh()}
        >
          Refresh
        </LoadingButton>
      </div>

      {policyQuery.loading ? (
        <div
          role="status"
          aria-busy="true"
          aria-label="Loading country access policy"
          className="flex flex-col gap-4"
        >
          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
            <div className="grid gap-4 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="flex flex-col gap-1.5">
                  <Skeleton
                    shape="text"
                    className="h-3.5"
                    style={{ width: "84px" }}
                  />
                  <Skeleton
                    className="rounded-full"
                    style={{ width: "96px", height: "22px" }}
                  />
                </div>
              ))}
            </div>
          </div>
          <Skeleton className="rounded-xl" style={{ height: "200px" }} />
        </div>
      ) : policyQuery.error && !policy ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-transparent bg-status-rose-background px-4 py-3">
          <span className="text-body-regular text-text-error-primary">
            {policyQuery.error.message}
          </span>
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiRefreshLine}
            isLoading={policyQuery.refreshing}
            type="button"
            onClick={() => void policyQuery.refresh()}
          >
            Retry
          </LoadingButton>
        </div>
      ) : !policy ? (
        <EmptyState
          figure="no-usage"
          size="page"
          title="Policy unavailable"
          description="Could not load the effective country access configuration."
        />
      ) : (
        <>
          <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-headline-medium text-text-primary">
                Effective geo-access policy
              </h2>
            </div>
            <div className="flex flex-col gap-5 pt-4">
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="flex flex-col gap-1">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Active mode
                  </dt>
                  <dd>
                    <Chip
                      variant="caption"
                      color={chipColor(modeChipTone(policy.config.mode))}
                    >
                      {formatModeLabel(policy.config.mode)}
                    </Chip>
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Policy source
                  </dt>
                  <dd>
                    <Chip
                      variant="caption"
                      color={
                        policy.config.source === "override" ? "purple" : "soft"
                      }
                    >
                      {policy.config.source === "override"
                        ? "Runtime override"
                        : "Env defaults"}
                    </Chip>
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Allowed countries
                  </dt>
                  <dd className="truncate font-mono text-body-medium text-text-primary">
                    {policy.config.allowedCountries.includes("*")
                      ? "All countries (*)"
                      : policy.config.allowedCountries.join(", ")}
                  </dd>
                </div>

                <div className="flex flex-col gap-1">
                  <dt className="text-body-2-regular text-text-tertiary">
                    Last updated
                  </dt>
                  <dd className="text-body-regular text-text-primary tabular-nums">
                    {formatDateTime(policy.config.updatedAt)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2.5 border-t border-border-button-default pt-4">
                <h2 className="text-body-medium text-text-primary">
                  Registered market capabilities
                </h2>

                {policy.markets.length === 0 ? (
                  <EmptyState
                    figure="no-files"
                    size="inline"
                    title="No markets registered"
                    description="Supported market capabilities appear here."
                  />
                ) : (
                  <>
                    <div className="flex flex-col divide-y divide-separator-border sm:hidden">
                      {policy.markets.map((market) => (
                        <div
                          key={market.countryCode}
                          className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-body-medium text-text-primary">
                              {market.name} ({market.countryCode})
                            </span>
                            <Chip
                              variant="caption"
                              color={market.signupEnabled ? "lime" : "soft"}
                            >
                              {market.signupEnabled ? "Enabled" : "Disabled"}
                            </Chip>
                          </div>
                          <span className="text-body-2-regular text-text-secondary">
                            Default {market.defaultCurrency} ·{" "}
                            {market.supportedCurrencies.join(", ")}
                          </span>
                          <span className="truncate font-mono text-caption-1-regular text-text-tertiary">
                            {market.supportedPaymentRails.join(", ")}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div
                      tabIndex={0}
                      role="region"
                      aria-label="Market capabilities table"
                      className="hidden overflow-x-auto focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:outline-none sm:block"
                    >
                      <Table
                        aria-label="Market capabilities table"
                        className="w-full min-w-160 table-fixed"
                      >
                        <TableHeader>
                          <TableColumn isRowHeader className="w-40">
                            Market
                          </TableColumn>
                          <TableColumn className="w-28">Default</TableColumn>
                          <TableColumn className="w-32">Currencies</TableColumn>
                          <TableColumn className="w-56">
                            Payment rails
                          </TableColumn>
                          <TableColumn className="w-28 text-end">
                            Signups
                          </TableColumn>
                        </TableHeader>
                        <TableBody>
                          {policy.markets.map((market) => (
                            <TableRow
                              key={market.countryCode}
                              id={market.countryCode}
                              className="cursor-pointer hover:bg-background-secondary-default"
                            >
                              <TableCell>
                                <span className="block truncate text-body-medium text-text-primary">
                                  {market.name}{" "}
                                  <span className="font-mono text-body-2-regular text-text-tertiary">
                                    {market.countryCode}
                                  </span>
                                </span>
                              </TableCell>
                              <TableCell>{market.defaultCurrency}</TableCell>
                              <TableCell>
                                <span className="block truncate font-mono text-body-2-regular text-text-secondary">
                                  {market.supportedCurrencies.join(", ")}
                                </span>
                              </TableCell>
                              <TableCell>
                                <span
                                  title={market.supportedPaymentRails.join(
                                    ", "
                                  )}
                                  className="block truncate font-mono text-body-2-regular text-text-secondary"
                                >
                                  {market.supportedPaymentRails.join(", ")}
                                </span>
                              </TableCell>
                              <TableCell className="text-end">
                                <Chip
                                  variant="caption"
                                  color={market.signupEnabled ? "lime" : "soft"}
                                >
                                  {market.signupEnabled
                                    ? "Enabled"
                                    : "Disabled"}
                                </Chip>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {canManagePolicy ? (
            <div className="grid gap-6 lg:grid-cols-2">
              <PolicyOverrideForm
                key={`${policy.config.source}:${policy.config.mode}:${policy.config.allowedCountries.join(",")}:${policy.config.updatedAt ?? ""}`}
                policy={policy}
                onUpdated={invalidatePolicyQueries}
              />

              <div className="rounded-3xl border border-border-button-default bg-background-full p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-headline-medium text-text-primary">
                    Geo verification bypass token
                  </h2>
                </div>
                <div className="flex flex-col gap-5 pt-4">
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
                        errorMessage={tokenCountryError ?? undefined}
                        onChange={(value) => {
                          setTokenCountryCode(value.toUpperCase())
                          if (tokenCountryError) setTokenCountryError(null)
                        }}
                        isInvalid={Boolean(tokenCountryError)}
                        validationBehavior="aria"
                        inputClassName="font-mono"
                      />

                      <div className="flex flex-col gap-1.5">
                        <span className="text-body-medium text-text-primary">
                          Token lifetime
                        </span>
                        <Select
                          aria-label={`${activeTtlLabel} — token lifetime`}
                          className="w-full"
                          selectedKey={ttlSeconds}
                          onSelectionChange={(key) =>
                            setTtlSeconds(String(key))
                          }
                        >
                          {TTL_OPTIONS.map((option) => (
                            <SelectItem
                              id={option.value}
                              key={option.value}
                              textValue={option.label}
                            >
                              {option.label}
                            </SelectItem>
                          ))}
                        </Select>
                      </div>
                    </div>

                    <Input
                      label="Note (optional)"
                      placeholder="Ticket reference or merchant onboarding verification"
                      value={tokenNote}
                      onChange={(value) => setTokenNote(value)}
                    />

                    <div className="flex justify-end">
                      <LoadingButton
                        variant="secondary"
                        size="small"
                        isLoading={issuingToken}
                        type="submit"
                      >
                        Issue bypass token
                      </LoadingButton>
                    </div>
                  </form>

                  {issuedToken ? (
                    <div className="flex flex-col gap-2.5 rounded-lg bg-background-secondary-default p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-body-2-medium text-text-primary">
                          Generated bypass token
                        </span>
                        <Button
                          variant="secondary"
                          size="xs"
                          leadingIcon={RiFileCopyLine}
                          type="button"
                          onClick={() => void handleCopyToken()}
                        >
                          Copy token
                        </Button>
                      </div>
                      <code className="block font-mono text-body-2-regular break-all text-text-primary">
                        {issuedToken.token}
                      </code>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-caption-1-regular text-text-tertiary tabular-nums">
                        <span>
                          Country scope: {issuedToken.countryCode ?? "Any"}
                        </span>
                        <span>
                          Expires {formatDateTime(issuedToken.expiresAt)}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-background-secondary-default px-4 py-3 text-body-regular text-text-secondary">
              Read-only view. Super admin permission is required to override
              country access policy or issue bypass tokens.
            </div>
          )}
        </>
      )}
    </div>
  )
}
