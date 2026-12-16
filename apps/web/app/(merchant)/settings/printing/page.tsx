"use client"

import * as React from "react"
import {
  defaultPrintConfig,
  type OrderDocumentType,
  type ParcelLabelSize,
  type PrintLocale,
  type PrintPaperSize,
} from "@hangbong/contracts"
import { PrinterIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import { Switch } from "@workspace/ui/components/ui/switch"
import { toast } from "@workspace/ui/components/ui/toast"
import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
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

const PAPER_SIZE_LABELS: Record<PrintPaperSize, string> = {
  "80mm": "80mm thermal",
  "58mm": "58mm thermal",
  "100x150": "100×150mm sticker",
  a4: "A4 sheet",
  a4_4up: "A4 sheet (4-up)",
}

const PARCEL_SIZE_LABELS: Record<ParcelLabelSize, string> = {
  "100x150": "100×150mm sticker",
  "80mm": "80mm thermal",
  a4_4up: "A4 sheet (4-up)",
}

const DOC_TYPE_LABELS: Record<OrderDocumentType, string> = {
  receipt: "Receipt",
  invoice: "Invoice",
  parcel_label: "Parcel sticker",
}

const LOCALE_LABELS: Record<PrintLocale, string> = {
  en: "English",
  km: "Khmer",
  both: "Bilingual (EN + KM)",
}

export default function PrintingSettingsPage() {
  const { activeStore } = useSettingsWorkspace()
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

  const defaults = defaultPrintConfig()
  const [defaultPaperSize, setDefaultPaperSize] =
    React.useState<PrintPaperSize>(defaults.defaultPaperSize)
  const [defaultParcelLabelSize, setDefaultParcelLabelSize] =
    React.useState<ParcelLabelSize>(defaults.defaultParcelLabelSize)
  const [defaultDocumentType, setDefaultDocumentType] =
    React.useState<OrderDocumentType>(defaults.defaultDocumentType)
  const [autoPrint80mmOnPaid, setAutoPrint80mmOnPaid] = React.useState(
    defaults.autoPrint80mmOnPaid
  )
  const [deviceAutoPrintOverride, setDeviceAutoPrintOverride] = React.useState<{
    storeId: string
    enabled: boolean
  } | null>(null)
  const storedDeviceAutoPrint = React.useSyncExternalStore(
    () => () => undefined,
    () => isDeviceAutoPrintEnabled(activeStore.id),
    () => true
  )
  const deviceAutoPrint =
    deviceAutoPrintOverride?.storeId === activeStore.id
      ? deviceAutoPrintOverride.enabled
      : storedDeviceAutoPrint
  const [hidePricesOnParcelLabel, setHidePricesOnParcelLabel] = React.useState(
    defaults.hidePricesOnParcelLabel
  )
  const [showStoreLogo, setShowStoreLogo] = React.useState(
    defaults.showStoreLogo
  )
  const [showTrackingQr, setShowTrackingQr] = React.useState(
    defaults.showTrackingQr
  )
  const [locale, setLocale] = React.useState<PrintLocale>(defaults.locale)
  const [headerText, setHeaderText] = React.useState(defaults.headerText)
  const [footerTextEn, setFooterTextEn] = React.useState(defaults.footerTextEn)
  const [footerTextKm, setFooterTextKm] = React.useState(defaults.footerTextKm)
  const [testingPrint, setTestingPrint] = React.useState(false)

  const [prevData, setPrevData] = React.useState<typeof printQuery.data>(
    undefined
  )
  if (printQuery.data && printQuery.data !== prevData) {
    const cfg = printQuery.data
    setPrevData(cfg)
    setDefaultPaperSize(cfg.defaultPaperSize)
    setDefaultParcelLabelSize(cfg.defaultParcelLabelSize)
    setDefaultDocumentType(cfg.defaultDocumentType)
    setAutoPrint80mmOnPaid(cfg.autoPrint80mmOnPaid)
    setHidePricesOnParcelLabel(cfg.hidePricesOnParcelLabel)
    setShowStoreLogo(cfg.showStoreLogo)
    setShowTrackingQr(cfg.showTrackingQr)
    setLocale(cfg.locale)
    setHeaderText(cfg.headerText)
    setFooterTextEn(cfg.footerTextEn)
    setFooterTextKm(cfg.footerTextKm)
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit) return
    const res = await updatePrint.mutate({
      defaultPaperSize,
      defaultParcelLabelSize,
      defaultDocumentType,
      autoPrint80mmOnPaid,
      hidePricesOnParcelLabel,
      showStoreLogo,
      showTrackingQr,
      locale,
      headerText: headerText.trim(),
      footerTextEn: footerTextEn.trim(),
      footerTextKm: footerTextKm.trim(),
    })
    if (!res.ok) {
      toast.warning({ heading: res.message })
      return
    }
    toast.success({ heading: "Print settings saved" })
  }

  const handleDeviceAutoPrintToggle = (checked: boolean) => {
    setDeviceAutoPrintOverride({ storeId: activeStore.id, enabled: checked })
    setDeviceAutoPrintEnabled(activeStore.id, checked)
    toast.success({
      heading: checked
        ? "Auto-print enabled on this device"
        : "Auto-print paused on this device",
    })
  }

  const handleTestPrint = async (size: PrintPaperSize) => {
    if (testingPrint) return
    setTestingPrint(true)
    try {
      const html = buildPrintTestPageHtml(activeStore.name, size, {
        defaultPaperSize,
        defaultParcelLabelSize,
        defaultDocumentType,
        hidePricesOnParcelLabel,
        showStoreLogo,
        showTrackingQr,
        locale,
        headerText,
        footerTextEn,
        footerTextKm,
      })
      await printHtmlInHiddenIframe(html)
      toast.success({ heading: `Sent ${PAPER_SIZE_LABELS[size]} test page` })
    } finally {
      setTestingPrint(false)
    }
  }

  if (printQuery.loading) {
    return <DashboardSettingsSkeleton />
  }

  return (
    <form onSubmit={(e) => void handleSave(e)} className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-title-small-medium text-text-primary">
            Printing &amp; labels
          </h1>
          <p className="text-body-small-regular text-text-secondary">
            Configure receipt paper sizes, parcel stickers, language, and
            automatic printing for paid orders.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Dropdown.Root>
            <Dropdown.Trigger
              buttonWithChevron
              mode="secondary"
              size="small"
              disabled={testingPrint}
              iconStart={<PrinterIcon aria-hidden="true" />}
            >
              {testingPrint ? "Printing..." : "Print test page"}
            </Dropdown.Trigger>
            <Dropdown.Content align="end" size={210}>
              <Dropdown.Label>Select paper size</Dropdown.Label>
              <Dropdown.Item onSelect={() => void handleTestPrint("80mm")}>
                80mm thermal receipt
              </Dropdown.Item>
              <Dropdown.Item onSelect={() => void handleTestPrint("58mm")}>
                58mm thermal receipt
              </Dropdown.Item>
              <Dropdown.Item onSelect={() => void handleTestPrint("100x150")}>
                100×150mm parcel sticker
              </Dropdown.Item>
              <Dropdown.Item onSelect={() => void handleTestPrint("a4")}>
                A4 invoice / receipt
              </Dropdown.Item>
            </Dropdown.Content>
          </Dropdown.Root>
          {canEdit ? (
            <Button
              type="submit"
              mode="primary"
              size="small"
              loading={{ isLoading: updatePrint.pending }}
            >
              Save changes
            </Button>
          ) : null}
        </div>
      </div>

      <SettingsGroup title="Paper and defaults">
        <SettingsRow
          title="Default invoice &amp; receipt paper"
          description="Used whenever you open an invoice or receipt print preview."
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                mode="secondary"
                disabled={!canEdit}
                className={SETTINGS_CONTROL_CLASS}
                aria-label="Default invoice and receipt paper"
              >
                {PAPER_SIZE_LABELS[defaultPaperSize]}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={220}>
                <Dropdown.RadioGroup
                  value={defaultPaperSize}
                  onValueChange={(v) =>
                    setDefaultPaperSize(v as PrintPaperSize)
                  }
                >
                  <Dropdown.RadioItem value="80mm">
                    80mm thermal
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="58mm">
                    58mm thermal
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="a4">A4 sheet</Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />
        <SettingsRow
          title="Default parcel sticker size"
          description="Applied to single and batch parcel sticker printing."
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                mode="secondary"
                disabled={!canEdit}
                className={SETTINGS_CONTROL_CLASS}
                aria-label="Default parcel sticker size"
              >
                {PARCEL_SIZE_LABELS[defaultParcelLabelSize]}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={220}>
                <Dropdown.RadioGroup
                  value={defaultParcelLabelSize}
                  onValueChange={(v) =>
                    setDefaultParcelLabelSize(v as ParcelLabelSize)
                  }
                >
                  <Dropdown.RadioItem value="100x150">
                    100×150mm sticker
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="80mm">
                    80mm thermal
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="a4_4up">
                    A4 sheet (4-up)
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />
        <SettingsRow
          title="Default document view"
          description="Document selected first when opening print preview."
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                mode="secondary"
                disabled={!canEdit}
                className={SETTINGS_CONTROL_CLASS}
                aria-label="Default document view"
              >
                {DOC_TYPE_LABELS[defaultDocumentType]}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={220}>
                <Dropdown.RadioGroup
                  value={defaultDocumentType}
                  onValueChange={(v) =>
                    setDefaultDocumentType(v as OrderDocumentType)
                  }
                >
                  <Dropdown.RadioItem value="receipt">
                    Receipt
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="parcel_label">
                    Parcel sticker
                  </Dropdown.RadioItem>
                  <Dropdown.RadioItem value="invoice">
                    Invoice
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />
        <SettingsRow
          title="Document language"
          description="Use English, Khmer, or bilingual labels across printed documents."
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                mode="secondary"
                disabled={!canEdit}
                className={SETTINGS_CONTROL_CLASS}
                aria-label="Document language"
              >
                {LOCALE_LABELS[locale]}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={220}>
                <Dropdown.RadioGroup
                  value={locale}
                  onValueChange={(v) => setLocale(v as PrintLocale)}
                >
                  <Dropdown.RadioItem value="en">English</Dropdown.RadioItem>
                  <Dropdown.RadioItem value="km">Khmer</Dropdown.RadioItem>
                  <Dropdown.RadioItem value="both">
                    Bilingual (EN + KM)
                  </Dropdown.RadioItem>
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Automation and privacy">
        <SettingsRow
          title="Auto-open print preview when an order is paid"
          description="Synced with store automation settings. Opens the print preview as soon as a paid order arrives."
          action={
            <Switch
              className="shrink-0"
              checked={autoPrint80mmOnPaid}
              disabled={!canEdit}
              onCheckedChange={setAutoPrint80mmOnPaid}
              aria-label="Auto-open print preview when an order is paid"
            />
          }
        />
        <SettingsRow
          title="Enable auto-print on this browser"
          description="Stored locally on this device so mobile phones or secondary laptops can stay quiet while the packing desk auto-prints."
          action={
            <Switch
              className="shrink-0"
              checked={deviceAutoPrint}
              onCheckedChange={handleDeviceAutoPrintToggle}
              aria-label="Enable auto-print on this browser"
            />
          }
        />
        <SettingsRow
          title="Hide item prices on parcel stickers by default"
          description="Suppresses unit prices and tracking QR on shipping stickers for gift privacy while keeping rider COD collection clear."
          action={
            <Switch
              className="shrink-0"
              checked={hidePricesOnParcelLabel}
              disabled={!canEdit}
              onCheckedChange={setHidePricesOnParcelLabel}
              aria-label="Hide item prices on parcel stickers by default"
            />
          }
        />
        <SettingsRow
          title="Show store logo on invoices and receipts"
          description="Includes your store mark in the header of A4 and thermal documents."
          action={
            <Switch
              className="shrink-0"
              checked={showStoreLogo}
              disabled={!canEdit}
              onCheckedChange={setShowStoreLogo}
              aria-label="Show store logo on invoices and receipts"
            />
          }
        />
        <SettingsRow
          title="Show order tracking QR code"
          description="Prints a scannable tracking QR on receipts and parcel stickers."
          action={
            <Switch
              className="shrink-0"
              checked={showTrackingQr}
              disabled={!canEdit}
              onCheckedChange={setShowTrackingQr}
              aria-label="Show order tracking QR code"
            />
          }
        />
      </SettingsGroup>

      <SettingsGroup title="Header and footer copy">
        <SettingsRow
          title="Header line"
          description="Optional line shown beneath store contact details (e.g. VAT ID or tagline)."
          align="start"
          action={
            <Input
              value={headerText}
              disabled={!canEdit}
              onChange={(e) => setHeaderText(e.target.value)}
              placeholder="e.g. Open daily 8:00 AM – 8:00 PM"
              maxLength={240}
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />
        <SettingsRow
          title="English footer note"
          description="Shown at the bottom of invoices and receipts."
          align="start"
          action={
            <Input
              value={footerTextEn}
              disabled={!canEdit}
              onChange={(e) => setFooterTextEn(e.target.value)}
              placeholder="Thank you for your order."
              maxLength={400}
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />
        <SettingsRow
          title="Khmer footer note"
          description="Shown when Khmer or bilingual document language is selected."
          align="start"
          action={
            <Input
              value={footerTextKm}
              disabled={!canEdit}
              onChange={(e) => setFooterTextKm(e.target.value)}
              placeholder="អរគុណសម្រាប់ការបញ្ជាទិញរបស់អ្នក។"
              maxLength={400}
              className={SETTINGS_CONTROL_CLASS}
            />
          }
        />
      </SettingsGroup>
    </form>
  )
}
