"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"
import type { StoreGrowthConfig } from "@hangbong/contracts"

import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { cx } from "@workspace/ui/utils/cx"
import { CommentRepliesTab } from "@/components/dashboard/auto-replies/comment-replies-tab"
import {
  ReviewRequestSection,
  UnpaidReminderSection,
} from "@/components/dashboard/auto-replies/order-follow-ups-tab"
import { QuickRepliesTab } from "@/components/dashboard/auto-replies/quick-replies-tab"
import {
  DashboardQueryError,
  DashboardSettingsSkeleton,
} from "@/components/dashboard/dashboard-skeletons"
import { GrowthRulesPanel } from "@/components/dashboard/growth-rules-panel"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { SettingsAiAutoReplySection } from "@/components/dashboard/settings-ai-auto-reply-section"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { ButtonNextLink } from "@/components/ui/links"
import { useGrowthSettings } from "@/hooks"
import {
  autoReplyTabHref,
  resolveAutoReplyTab,
  visibleAutoReplyTabs,
  type AutoReplyTab,
} from "@/lib/auto-replies"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"

const TAB_LABELS: Record<AutoReplyTab, { en: string; km: string }> = {
  keywords: { en: "Keywords", km: "ពាក្យគន្លឹះ" },
  comments: { en: "Comments", km: "មតិ" },
  ai: { en: "AI", km: "AI" },
  "follow-ups": { en: "Follow-ups", km: "ការតាមដាន" },
  "quick-replies": { en: "Quick replies", km: "ចម្លើយរហ័ស" },
}

export function AutoRepliesWorkspace() {
  const { activeStore } = useHangBong()
  // A new store starts fresh, so no draft carries over from the last one.
  return <AutoRepliesInner key={activeStore.id} />
}

function AutoRepliesInner() {
  const {
    activeStore,
    role,
    locale,
    storeStatus,
    botUiConfig,
    updateStoreBotUiConfig,
    aiAutoReplyConfig,
    updateStoreAiAutoReplyConfig,
  } = useHangBong()
  const impersonation = useImpersonationSession()
  const searchParams = useSearchParams()
  const isKm = locale === "km"

  const canEditReplies = hasStorePermission(role, "builder:edit")
  const canManageBot = hasStorePermission(role, "settings:bot")
  const canViewQuickReplies =
    Boolean(impersonation) || hasStorePermission(role, "inbox:view")
  const readOnly = Boolean(impersonation)
  const tabs = visibleAutoReplyTabs({
    canEditReplies,
    canManageBot,
    canViewQuickReplies,
  })
  const activeTab = resolveAutoReplyTab(searchParams.get("tab"), tabs)

  const growthQuery = useGrowthSettings(
    activeStore.id,
    { impersonationSessionId: impersonation?.id },
    { enabled: canEditReplies }
  )

  // Forms open only with real saved settings. Editing defaults after a failed
  // load would overwrite what the store already has.
  const renderGrowth = (
    children: (saved: StoreGrowthConfig) => React.ReactNode
  ) =>
    growthQuery.data ? (
      children(growthQuery.data)
    ) : growthQuery.error ? (
      <DashboardQueryError
        title={
          isKm
            ? "មិនអាចផ្ទុកការឆ្លើយតបស្វ័យប្រវត្តិបានទេ"
            : "Could not load auto-replies"
        }
        message={growthQuery.error.message}
        onRetry={() => void growthQuery.refresh()}
        retrying={growthQuery.refreshing}
      />
    ) : (
      <DashboardSettingsSkeleton
        label={isKm ? "កំពុងផ្ទុកការឆ្លើយតបស្វ័យប្រវត្តិ" : "Loading auto-replies"}
      />
    )

  const renderStore = (children: () => React.ReactNode) =>
    storeStatus.updatedAt ? (
      children()
    ) : storeStatus.error ? (
      <DashboardQueryError
        title={
          isKm ? "មិនអាចផ្ទុកការកំណត់ហាងបានទេ" : "Could not load store settings"
        }
        message={storeStatus.error}
        onRetry={() => void storeStatus.retry()}
        retrying={storeStatus.refreshing}
      />
    ) : (
      <DashboardSettingsSkeleton
        label={isKm ? "កំពុងផ្ទុកការកំណត់ហាង" : "Loading store settings"}
      />
    )

  const welcome =
    (isKm ? botUiConfig.welcomeTextKm?.trim() : "") || botUiConfig.welcomeText

  const panels: Record<AutoReplyTab, () => React.ReactNode> = {
    keywords: () => (
      <>
        {renderStore(() => (
          <SettingsGroup>
            <SettingsRow
              title={isKm ? "សារស្វាគមន៍" : "Welcome message"}
              description={<span className="leading-relaxed">{welcome}</span>}
              action={
                <ButtonNextLink
                  variant="secondary"
                  size="small"
                  href="/dashboard/builder"
                >
                  {isKm ? "កែក្នុងឆាតបូត" : "Edit in Chat bot"}
                </ButtonNextLink>
              }
            />
          </SettingsGroup>
        ))}
        {renderGrowth((saved) => (
          <GrowthRulesPanel
            storeId={activeStore.id}
            savedRules={saved.keywordRules}
            canEdit={canEditReplies && !readOnly}
            isKm={isKm}
            initialPlannedPostId={searchParams.get("plannedPostId")}
            initialExternalPostId={searchParams.get("externalPostId")}
          />
        ))}
      </>
    ),
    comments: () =>
      renderGrowth((saved) => (
        <CommentRepliesTab
          storeId={activeStore.id}
          saved={saved.liveCommentCapture}
          canEdit={canEditReplies && !readOnly}
          isKm={isKm}
        />
      )),
    ai: () =>
      renderStore(() => (
        <SettingsAiAutoReplySection
          config={aiAutoReplyConfig}
          locale={locale}
          readOnly={!canManageBot || readOnly}
          onSave={updateStoreAiAutoReplyConfig}
        />
      )),
    "follow-ups": () => (
      <>
        {canEditReplies
          ? renderGrowth((saved) => (
              <UnpaidReminderSection
                storeId={activeStore.id}
                saved={saved.unpaidReminder}
                canEdit={!readOnly}
                isKm={isKm}
              />
            ))
          : null}
        {renderStore(() => (
          <ReviewRequestSection
            botUiConfig={botUiConfig}
            onSave={updateStoreBotUiConfig}
            canEdit={canManageBot && !readOnly}
            isKm={isKm}
          />
        ))}
      </>
    ),
    "quick-replies": () => <QuickRepliesTab isKm={isKm} />,
  }

  if (!activeTab) return null

  return (
    <div className="mx-auto flex w-full max-w-204 flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1
          className={cx(
            "text-title-1-medium text-text-primary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm ? "ស្វ័យប្រវត្តិកម្ម" : "Automation"}
        </h1>
        <p
          className={cx(
            "text-body-regular text-text-secondary",
            isKm && "leading-relaxed"
          )}
        >
          {isKm
            ? "ការឆ្លើយតបស្វ័យប្រវត្តិ ការតាមដាន និងចម្លើយរហ័សក្នុងប្រអប់សារ។"
            : "Automated replies, follow-ups, and saved inbox responses."}
        </p>
      </div>

      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(next) =>
          window.history.replaceState(
            null,
            "",
            autoReplyTabHref(next as AutoReplyTab)
          )
        }
        className="gap-5"
      >
        <TabList
          aria-label={isKm ? "ប្រភេទឆ្លើយតបស្វ័យប្រវត្តិ" : "Kinds of auto-reply"}
        >
          {tabs.map((tab) => (
            <Tab key={tab} id={tab}>
              <span className={cx(isKm && "leading-relaxed")}>
                {isKm ? TAB_LABELS[tab].km : TAB_LABELS[tab].en}
              </span>
            </Tab>
          ))}
        </TabList>
        {tabs.map((tab) => (
          // Hidden tabs stay mounted, so unsaved text survives switching.
          <TabPanel
            key={tab}
            id={tab}
            shouldForceMount
            className="flex w-full flex-col gap-6 data-inert:hidden"
          >
            {panels[tab]()}
          </TabPanel>
        ))}
      </Tabs>
    </div>
  )
}
