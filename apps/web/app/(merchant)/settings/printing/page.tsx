"use client"

import * as React from "react"
import dynamic from "next/dynamic"
import {
  defaultPrintConfig,
  type PrintPaperSize,
  type StorePrintConfig,
} from "@hangbong/contracts"

import { toast } from "@/lib/toast"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { PAPER_SIZE_LABELS } from "@/components/dashboard/printing-paper-preview"
import { CanvasStudioSkeleton } from "@/components/ui/page-skeleton"

const PrintingCanvasStudio = dynamic(
  () =>
    import("@/components/dashboard/printing-canvas-studio").then(
      (mod) => mod.PrintingCanvasStudio
    ),
  {
    ssr: false,
    loading: () => (
      <CanvasStudioSkeleton
        variant="printing"
        label="Loading printing studio"
      />
    ),
  }
)
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { usePrintSettings, useUpdatePrintSettings } from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import {
  buildPrintTestPageHtml,
  isDeviceAutoPrintEnabled,
  printHtmlInHiddenIframe,
  setDeviceAutoPrintEnabled,
} from "@/lib/order-documents"

function subscribeNoop(): () => void {
  return () => undefined
}

export default function PrintingSettingsPage() {
  const { activeStore, locale } = useSettingsWorkspace()
  const { role } = useHangBong()
  const impersonation = useImpersonationSession()
  const canEdit =
    hasStorePermission(role, "settings:delivery") && !impersonation

  const printQuery = usePrintSettings(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })
  const updatePrint = useUpdatePrintSettings(activeStore.id, {
    impersonationSessionId: impersonation?.id,
  })

  const [config, setConfig] = React.useState<StorePrintConfig>(() =>
    defaultPrintConfig()
  )
  const [savedSnapshot, setSavedSnapshot] = React.useState<string>(() =>
    JSON.stringify(defaultPrintConfig())
  )
  const [prevData, setPrevData] =
    React.useState<typeof printQuery.data>(undefined)
  if (printQuery.data && printQuery.data !== prevData) {
    setPrevData(printQuery.data)
    setConfig(printQuery.data)
    setSavedSnapshot(JSON.stringify(printQuery.data))
  }

  const [deviceAutoPrintOverride, setDeviceAutoPrintOverride] = React.useState<{
    storeId: string
    enabled: boolean
  } | null>(null)
  const storedDeviceAutoPrint = React.useSyncExternalStore(
    subscribeNoop,
    () => isDeviceAutoPrintEnabled(activeStore.id),
    () => true
  )
  const deviceAutoPrint =
    deviceAutoPrintOverride?.storeId === activeStore.id
      ? deviceAutoPrintOverride.enabled
      : storedDeviceAutoPrint

  const [testingPrint, setTestingPrint] = React.useState(false)

  const normalizedDraft = React.useMemo<StorePrintConfig>(
    () => ({
      ...config,
      headerText: config.headerText.trim(),
      footerTextEn: config.footerTextEn.trim(),
      footerTextKm: config.footerTextKm.trim(),
    }),
    [config]
  )
  const isDirty = JSON.stringify(normalizedDraft) !== savedSnapshot

  const handleConfigChange = React.useCallback(
    (patch: Partial<StorePrintConfig>) => {
      setConfig((prev) => ({ ...prev, ...patch }))
    },
    []
  )

  const handleSave = React.useCallback(async () => {
    if (!canEdit || updatePrint.pending) return
    const res = await updatePrint.mutate(normalizedDraft)
    if (!res.ok) {
      toast.warning(res.message)
      return
    }
    setConfig(normalizedDraft)
    setSavedSnapshot(JSON.stringify(normalizedDraft))
    toast.success("Print settings saved")
  }, [canEdit, normalizedDraft, updatePrint])

  const handleDeviceAutoPrintToggle = React.useCallback(
    (checked: boolean) => {
      setDeviceAutoPrintOverride({ storeId: activeStore.id, enabled: checked })
      setDeviceAutoPrintEnabled(activeStore.id, checked)
      toast.success(
        checked
          ? "Auto-print enabled on this device"
          : "Auto-print paused on this device"
      )
    },
    [activeStore.id]
  )

  const handleTestPrint = React.useCallback(
    async (size: PrintPaperSize) => {
      if (testingPrint) return
      setTestingPrint(true)
      try {
        const html = buildPrintTestPageHtml(
          activeStore.name,
          size,
          normalizedDraft
        )
        await printHtmlInHiddenIframe(html)
        toast.success(`Sent ${PAPER_SIZE_LABELS[size]} test page`)
      } finally {
        setTestingPrint(false)
      }
    },
    [activeStore.name, normalizedDraft, testingPrint]
  )

  if (printQuery.loading) {
    return (
      <CanvasStudioSkeleton
        variant="printing"
        label="Loading printing studio"
      />
    )
  }

  return (
    <PrintingCanvasStudio
      store={{
        name: activeStore.name,
        location: activeStore.location,
        supportHandle: activeStore.supportHandle,
        logoUrl: activeStore.logoUrl,
        currency: activeStore.currency,
      }}
      config={config}
      deviceAutoPrint={deviceAutoPrint}
      canEdit={canEdit}
      isDirty={isDirty}
      saving={updatePrint.pending}
      testingPrint={testingPrint}
      onConfigChange={handleConfigChange}
      onDeviceAutoPrintChange={handleDeviceAutoPrintToggle}
      onTestPrint={(size) => void handleTestPrint(size)}
      onSave={() => void handleSave()}
      onReset={() => setConfig(JSON.parse(savedSnapshot) as StorePrintConfig)}
      locale={locale}
    />
  )
}
