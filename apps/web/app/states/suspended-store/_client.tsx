"use client"

import * as React from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import "./switcher.css"
import {
  RiBillLine,
  RiBox3Line,
  RiDashboardLine,
  RiGroupLine,
  RiInboxLine,
  RiSettings3Line,
  RiStore2Line,
} from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { cx } from "@workspace/ui/utils/cx"
import { useTheme } from "@/components/theme-provider"
import { toast } from "@/lib/toast"
import { StatusPage } from "@/components/feedback/status-page"
import { BoardUIScope } from "@/components/ui/boardui-scope"
import { StoreSwitcher } from "@/components/store-switcher"
import {
  ALL_STATE_IDS,
  BREAK_DATASETS,
  WORKBENCH_GROUPS,
  WORKBENCH_SCENARIOS,
  getEffectiveScenario,
  parseBreakDataset,
  parseWorkbenchState,
  type BreakDatasetId,
  type SuspendedStoreStateId,
  type WorkbenchStore,
} from "./fixtures"

const NAV_ITEMS = [
  { id: "inbox", en: "Inbox", km: "ប្រអប់សារ", icon: RiInboxLine },
  { id: "overview", en: "Overview", km: "ទិដ្ឋភាពទូទៅ", icon: RiDashboardLine },
  { id: "orders", en: "Orders", km: "ការបញ្ជាទិញ", icon: RiBillLine },
  { id: "products", en: "Products", km: "ផលិតផល", icon: RiBox3Line },
  { id: "stores", en: "Stores", km: "ហាង", icon: RiStore2Line },
  { id: "team", en: "Team", km: "ក្រុមការងារ", icon: RiGroupLine },
  { id: "settings", en: "Settings", km: "ការកំណត់", icon: RiSettings3Line },
] as const

function containsKhmer(text: string): boolean {
  return /[\u1780-\u17FF]/.test(text)
}

function formatSuspendedDate(iso: string | null, isKm: boolean): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(isKm ? "km-KH" : "en-US", {
    dateStyle: "medium",
    timeZone: "Asia/Phnom_Penh",
  }).format(date)
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  )
}

function SuspendedStoreStage({
  stateId,
  dataset,
  onSelectState,
}: {
  stateId: SuspendedStoreStateId
  dataset: BreakDatasetId
  onSelectState: (next: SuspendedStoreStateId) => void
}) {
  const scenario = React.useMemo(
    () => getEffectiveScenario(stateId, dataset),
    [stateId, dataset]
  )
  const [selectedStoreId, setSelectedStoreId] = React.useState(
    scenario.initialStoreId
  )

  const activeStore: WorkbenchStore | undefined =
    scenario.stores.find((store) => store.id === selectedStoreId) ??
    scenario.stores[0]
  const isKm = scenario.locale === "km"
  const isSuspended = activeStore?.status === "suspended"
  const firstOtherActiveStore = scenario.stores.find(
    (store) => store.id !== activeStore?.id && store.status === "active"
  )
  const suspendedDateLabel = formatSuspendedDate(
    activeStore?.suspendedAt ?? null,
    isKm
  )
  const reasonText = activeStore?.suspendedReason?.trim() ?? ""

  const switcherOptions = React.useMemo(
    () =>
      scenario.stores.map((store) => ({
        id: store.id,
        name:
          store.status === "suspended"
            ? isKm
              ? `${store.name} · ត្រូវបានផ្អាក`
              : `${store.name} · Suspended`
            : store.name,
        location: store.location,
        logoUrl: store.logoUrl,
        memberCount: store.memberCount,
      })),
    [scenario.stores, isKm]
  )

  const handleStoreChange = (nextStoreId: string) => {
    setSelectedStoreId(nextStoreId)
    const nextStore = scenario.stores.find((s) => s.id === nextStoreId)
    if (
      stateId === "multi-suspended-selected" &&
      nextStore?.status === "active"
    ) {
      onSelectState("switch-back-active")
    } else if (
      stateId === "switch-back-active" &&
      nextStore?.status === "suspended"
    ) {
      onSelectState("multi-suspended-selected")
    }
  }

  return (
    <div className="flex min-h-160 w-full flex-col overflow-hidden rounded-3xl border border-border-button-default bg-background-full md:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-separator-border bg-background-secondary-default md:w-64 md:border-r md:border-b-0">
        <div className="p-3">
          <StoreSwitcher
            stores={switcherOptions}
            value={activeStore?.id ?? ""}
            locale={scenario.locale}
            onValueChange={handleStoreChange}
            onSettingsClick={() =>
              toast.info(
                isSuspended
                  ? isKm
                    ? "ហាងត្រូវបានផ្អាក។ ទាក់ទងក្រុមគាំទ្រដើម្បីបើកដំណើរការឡើងវិញ។"
                    : "Store suspended. Contact support to restore access."
                  : isKm
                    ? "បានបើកការកំណត់ហាង"
                    : "Store settings opened"
              )
            }
            onInviteClick={() =>
              toast.info(
                isSuspended
                  ? isKm
                    ? "ហាងត្រូវបានផ្អាក។ ទាក់ទងក្រុមគាំទ្រដើម្បីបើកដំណើរការឡើងវិញ។"
                    : "Store suspended. Contact support to restore access."
                  : isKm
                    ? "បានបើកការអញ្ជើញបុគ្គលិក"
                    : "Staff invite opened"
              )
            }
            onLogout={() => {
              toast.info(isKm ? "បានចាកចេញ" : "Signed out")
            }}
          />
        </div>
        <div
          role="separator"
          className="h-px w-full shrink-0 bg-separator-border"
        />
        <nav
          aria-label={isKm ? "ម៉ឺនុយហាង" : "Store navigation"}
          className="flex flex-1 flex-col gap-0.5 p-2"
        >
          {NAV_ITEMS.map((item, idx) => {
            const isSelected = !isSuspended && idx === 1
            return (
              <button
                key={item.id}
                type="button"
                disabled={isSuspended}
                className={cx(
                  "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-body-regular transition-none",
                  isSuspended
                    ? "cursor-not-allowed text-text-tertiary opacity-50"
                    : isSelected
                      ? "bg-background-tertiary-default font-medium text-text-primary"
                      : "text-text-secondary hover:bg-background-secondary-default hover:text-text-primary",
                  isKm && "leading-relaxed"
                )}
              >
                <item.icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0 truncate">
                  {isKm ? item.km : item.en}
                </span>
              </button>
            )
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-background-full">
        <header className="flex items-center justify-between gap-3 border-b border-separator-border bg-background-full px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={cx(
                "min-w-0 truncate text-headline-medium text-text-primary",
                activeStore &&
                  containsKhmer(activeStore.name) &&
                  "leading-relaxed"
              )}
            >
              {activeStore?.name ?? (isKm ? "មិនមានហាង" : "No store selected")}
            </span>
            {activeStore ? (
              <Chip
                variant="caption"
                color={isSuspended ? "rose" : "lime"}
                className="shrink-0"
              >
                {isSuspended
                  ? isKm
                    ? "ត្រូវបានផ្អាក"
                    : "Suspended"
                  : isKm
                    ? "សកម្ម"
                    : "Active"}
              </Chip>
            ) : null}
          </div>
          {firstOtherActiveStore && isSuspended ? (
            <Button
              variant="secondary"
              size="small"
              type="button"
              onClick={() => handleStoreChange(firstOtherActiveStore.id)}
              className="shrink-0"
            >
              {isKm ? "ប្តូរហាង" : "Switch store"}
            </Button>
          ) : null}
        </header>

        {!activeStore ? (
          <StatusPage
            variant="embedded"
            tone="neutral"
            code={isKm ? "ស្ថានភាពហាង" : "Store status"}
            label={isKm ? "មិនមានហាង" : "No stores"}
            title={isKm ? "មិនទាន់មានហាងទេ" : "No stores available"}
            description={
              isKm
                ? "បង្កើតហាងថ្មី ដើម្បីចាប់ផ្តើមគ្រប់គ្រងការបញ្ជាទិញ និងផលិតផល។"
                : "Create a store to start managing orders and products."
            }
          />
        ) : isSuspended ? (
          <StatusPage
            variant="embedded"
            tone="red"
            role="alert"
            code={suspendedDateLabel ?? (isKm ? "ស្ថានភាពហាង" : "Store status")}
            label={isKm ? "ត្រូវបានផ្អាក" : "Suspended"}
            title={isKm ? "ហាងនេះត្រូវបានផ្អាក" : "Store suspended"}
            description={
              reasonText
                ? isKm
                  ? "បូត Telegram ការបញ្ជាទិញតាម Mini App និងការកែប្រែក្នុងហាងត្រូវបានផ្អាករហូតដល់ការត្រួតពិនិត្យបញ្ចប់។"
                  : "Telegram bot, Mini App checkout, and store actions are paused until review is complete."
                : isKm
                  ? "បូត Telegram ការបញ្ជាទិញតាម Mini App និងការកែប្រែក្នុងហាងត្រូវបានផ្អាក។ មិនមានមូលហេតុត្រូវបានបញ្ជាក់ទេ។ ទាក់ទងក្រុមគាំទ្រដើម្បីស្នើសុំការត្រួតពិនិត្យ។"
                  : "Telegram bot, Mini App checkout, and store actions are paused. No reason was listed. Contact support to request a review."
            }
            className={cx(isKm && "leading-relaxed")}
            primaryAction={
              <Button
                size="small"
                type="button"
                onClick={() =>
                  toast.info(
                    isKm ? "កំពុងបើកការទាក់ទងក្រុមគាំទ្រ…" : "Opening support…"
                  )
                }
              >
                {isKm ? "ទាក់ទងក្រុមគាំទ្រ" : "Contact support"}
              </Button>
            }
            secondaryAction={
              firstOtherActiveStore ? (
                <Button
                  variant="secondary"
                  size="small"
                  type="button"
                  onClick={() => handleStoreChange(firstOtherActiveStore.id)}
                >
                  {isKm ? "ប្តូរហាង" : "Switch store"}
                </Button>
              ) : undefined
            }
            footer={
              reasonText ? (
                <div className="rounded-xl bg-background-secondary-default px-3.5 py-3">
                  <p className="text-body-2-medium text-text-secondary">
                    {isKm ? "មូលហេតុ" : "Reason"}
                  </p>
                  <p
                    className={cx(
                      "mt-1 max-w-prose text-body-regular wrap-anywhere text-text-primary",
                      containsKhmer(reasonText) && "leading-relaxed"
                    )}
                  >
                    {reasonText}
                  </p>
                </div>
              ) : undefined
            }
          />
        ) : (
          <div className="flex flex-1 flex-col gap-5 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-title-3-medium text-text-primary">
                  {isKm ? "ទិដ្ឋភាពទូទៅថ្ងៃនេះ" : "Today overview"}
                </h1>
                <p className="mt-1 text-body-regular text-text-secondary">
                  {activeStore.location}
                </p>
              </div>
              <Button
                size="small"
                type="button"
                onClick={() =>
                  toast.success(
                    isKm
                      ? "ហាងសកម្ម — សកម្មភាពដំណើរការធម្មតា"
                      : "Active store — actions work normally"
                  )
                }
              >
                {isKm ? "បង្កើតផលិតផល" : "Add product"}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-3xl border border-border-button-default bg-background-full p-4">
                <p className="text-body-2-regular text-text-secondary">
                  {isKm ? "ការបញ្ជាទិញថ្ងៃនេះ" : "Today orders"}
                </p>
                <p className="mt-1 text-title-1-medium text-text-primary tabular-nums">
                  {activeStore.todayOrders}
                </p>
              </div>
              <div className="rounded-3xl border border-border-button-default bg-background-full p-4">
                <p className="text-body-2-regular text-text-secondary">
                  {isKm ? "ចំណូលថ្ងៃនេះ" : "Today revenue"}
                </p>
                <p className="mt-1 text-title-1-medium text-text-primary tabular-nums">
                  {activeStore.todayRevenueLabel}
                </p>
              </div>
              <div className="rounded-3xl border border-border-button-default bg-background-full p-4">
                <p className="text-body-2-regular text-text-secondary">
                  {isKm ? "រង់ចាំផ្ទៀងផ្ទាត់" : "Awaiting verification"}
                </p>
                <p className="mt-1 text-title-1-medium text-text-primary tabular-nums">
                  {activeStore.awaitingVerification}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function SuspendedStoreWorkbenchInner() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { resolvedTheme, setTheme } = useTheme()
  const [hidden, setHidden] = React.useState(false)
  const navRef = React.useRef<HTMLElement | null>(null)

  const stateId = parseWorkbenchState(searchParams.get("__state"))
  const dataset = parseBreakDataset(searchParams.get("data"))
  const themeParam = searchParams.get("theme")
  const zoom200 = searchParams.get("zoom") === "200"

  React.useEffect(() => {
    if (themeParam === "dark" || themeParam === "light") {
      setTheme(themeParam)
    }
  }, [setTheme, themeParam])

  React.useEffect(() => {
    const root = document.documentElement
    const prev = root.style.fontSize
    if (zoom200) {
      root.style.fontSize = "200%"
    }
    return () => {
      root.style.fontSize = prev
    }
  }, [zoom200])

  const updateParam = React.useCallback(
    (key: string, value: string | null) => {
      const params = new URLSearchParams(searchParams.toString())
      if (value === null) params.delete(key)
      else params.set(key, value)
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [pathname, router, searchParams]
  )

  const selectState = React.useCallback(
    (next: SuspendedStoreStateId) => updateParam("__state", next),
    [updateParam]
  )

  React.useEffect(() => {
    const activeButton = navRef.current?.querySelector<HTMLButtonElement>(
      `button[data-state="${stateId}"]`
    )
    activeButton?.scrollIntoView({ block: "nearest" })
  }, [stateId])

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isEditableTarget(event.target)
      ) {
        return
      }
      if (event.key === "h" || event.key === "H") {
        event.preventDefault()
        setHidden((prev) => !prev)
        return
      }
      if (
        event.key === "ArrowDown" ||
        event.key === "ArrowRight" ||
        event.key === "ArrowUp" ||
        event.key === "ArrowLeft"
      ) {
        event.preventDefault()
        const idx = ALL_STATE_IDS.indexOf(stateId)
        const delta =
          event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1
        const nextIdx =
          (idx + delta + ALL_STATE_IDS.length) % ALL_STATE_IDS.length
        const nextId = ALL_STATE_IDS[nextIdx]
        if (nextId) selectState(nextId)
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [selectState, stateId])

  return (
    <BoardUIScope>
      <div className="state-page">
        <div
          className="state-layout"
          data-switcher-hidden={hidden ? "true" : "false"}
        >
          <nav
            ref={navRef}
            className="state-switcher"
            aria-label="States"
            data-hidden={hidden ? "true" : "false"}
          >
            {WORKBENCH_GROUPS.map((group) => (
              <div
                key={group.id}
                className="state-switcher-group"
                role="group"
                aria-labelledby={group.id}
              >
                <span className="state-switcher-heading" id={group.id}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 16 16"
                    width="12"
                    height="12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 3v4a3 3 0 0 0 3 3h7" />
                    <path d="m10 7 3 3-3 3" />
                  </svg>
                  {group.heading}
                </span>
                {group.states.map((id) => {
                  const scenario = WORKBENCH_SCENARIOS[id]
                  return (
                    <button
                      key={id}
                      type="button"
                      data-state={id}
                      aria-pressed={id === stateId}
                      onClick={() => selectState(id)}
                    >
                      {scenario.label}
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>

          <div
            className="state-switcher-select"
            data-hidden={hidden ? "true" : "false"}
          >
            <select
              aria-label="State"
              value={stateId}
              onChange={(event) =>
                selectState(parseWorkbenchState(event.target.value))
              }
            >
              {WORKBENCH_GROUPS.map((group) => (
                <optgroup key={group.id} label={group.heading}>
                  {group.states.map((id) => (
                    <option key={id} value={id}>
                      {WORKBENCH_SCENARIOS[id].label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m4 6 4 4 4-4" />
            </svg>
          </div>

          <div className="state-stage">
            <SuspendedStoreStage
              key={`${stateId}:${dataset}`}
              stateId={stateId}
              dataset={dataset}
              onSelectState={selectState}
            />
          </div>
        </div>

        <div
          className="break-toggle-bar"
          role="toolbar"
          aria-label="Break UI controls"
        >
          <div className="break-toggle-group" role="group" aria-label="Dataset">
            {BREAK_DATASETS.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={dataset === item.id}
                onClick={() => updateParam("data", item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="break-toggle-sep" aria-hidden="true" />
          <div
            className="break-toggle-group"
            role="group"
            aria-label="Environment"
          >
            <button
              type="button"
              aria-pressed={resolvedTheme === "dark"}
              onClick={() =>
                updateParam(
                  "theme",
                  resolvedTheme === "dark" ? "light" : "dark"
                )
              }
            >
              Dark
            </button>
            <button
              type="button"
              aria-pressed={zoom200}
              onClick={() => updateParam("zoom", zoom200 ? null : "200")}
            >
              200%
            </button>
          </div>
        </div>
      </div>
    </BoardUIScope>
  )
}

export default function SuspendedStoreWorkbenchClient() {
  return (
    <React.Suspense fallback={null}>
      <SuspendedStoreWorkbenchInner />
    </React.Suspense>
  )
}
