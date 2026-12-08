"use client"

import { Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { UploadIcon } from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { SettingsPaywaySection } from "@/components/dashboard/settings-payway-section"
import { SettingsQrAccountsSection } from "@/components/dashboard/settings-qr-accounts-section"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { LightboxImage } from "@/components/ui/image-lightbox"
import {
  PAYMENT_MODE_LABELS,
  type PaymentMode,
} from "@/lib/hangbong-types"
import { toSafeMediaUrl } from "@/lib/media-url"

const PAYMENT_MODES: PaymentMode[] = [
  "static_qr",
  "emvco_khqr",
  "dynamic_khqr_pro",
]

export default function SettingsPaymentsPage() {
  const {
    activeStore,
    impersonation,
    canManageStore,
    storeUnavailable,
    settingsBusy,
    name,
    storeCurrency,
    paymentMode,
    setPaymentMode,
    bakongAccountId,
    setBakongAccountId,
    bakongError,
    setBakongError,
    accountInformation,
    setAccountInformation,
    accountInfoError,
    setAccountInfoError,
    acquiringBank,
    setAcquiringBank,
    acquiringBankError,
    setAcquiringBankError,
    staticQrImageUrl,
    setStaticQrImageUrl,
    uploadingQr,
    qrFileInputRef,
    handleStaticQrUpload,
    scheduleStoreSave,
    flushStoreSave,
    handleFieldKeyDown,
  } = useSettingsWorkspace()

  if (storeUnavailable || !canManageStore) return null

  return (
    <div id="settings-payments" className="flex flex-col gap-8">
      <SettingsGroup
        title="KHQR payments"
        footer={
          paymentMode !== "static_qr"
            ? "Account info is required by banks like ACLEDA that share one Bakong ID."
            : undefined
        }
      >
        <SettingsRow
          title="KHQR payment mode"
          description={
            <span className="inline-flex flex-wrap items-center gap-2">
              {PAYMENT_MODE_LABELS[paymentMode].description}
              {paymentMode === "dynamic_khqr_pro" ? (
                <Badge
                  title={
                    activeStore.kycStatus === "verified"
                      ? "KYC verified"
                      : "KYC pending"
                  }
                  type={
                    activeStore.kycStatus === "verified" ? "green" : "amber"
                  }
                  size="micro"
                />
              ) : null}
            </span>
          }
          action={
            <Dropdown.Root>
              <Dropdown.Trigger
                buttonWithChevron
                size="small"
                aria-label="KHQR payment mode"
                className={SETTINGS_DROPDOWN_CLASS}
              >
                {PAYMENT_MODE_LABELS[paymentMode].title}
              </Dropdown.Trigger>
              <Dropdown.Content align="end" size={220}>
                <Dropdown.RadioGroup
                  value={paymentMode}
                  onValueChange={(next) => {
                    const nextMode = next as PaymentMode
                    setPaymentMode(nextMode)
                    flushStoreSave({ paymentMode: nextMode }, false)
                  }}
                >
                  {PAYMENT_MODES.map((mode) => (
                    <Dropdown.RadioItem key={mode} value={mode}>
                      {PAYMENT_MODE_LABELS[mode].title}
                    </Dropdown.RadioItem>
                  ))}
                </Dropdown.RadioGroup>
              </Dropdown.Content>
            </Dropdown.Root>
          }
        />

        <div
          key={paymentMode === "static_qr" ? "static-qr" : "bakong-account"}
          className="divide-y divide-border-gray starting:translate-y-1 starting:opacity-0 starting:blur-xs transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none motion-reduce:starting:translate-y-0"
        >
          {paymentMode === "static_qr" ? (
            <>
              <input
                ref={qrFileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                className="hidden"
                onChange={(event) => void handleStaticQrUpload(event)}
              />
              <SettingsRow
                title="Bank QR image"
                description="Sent as-is at checkout, without an amount filled in."
                action={
                  <>
                    <Button
                      type="button"
                      mode="secondary"
                      size="small"
                      disabled={settingsBusy}
                      iconStart={<UploadIcon aria-hidden="true" />}
                      loading={{ isLoading: uploadingQr }}
                      onClick={() => qrFileInputRef.current?.click()}
                    >
                      {staticQrImageUrl ? "Replace QR image" : "Upload QR image"}
                    </Button>
                    {staticQrImageUrl ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="small"
                        disabled={uploadingQr || settingsBusy}
                        iconStart={
                          <HugeiconsIcon
                            icon={Delete02Icon}
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                        }
                        onClick={() => {
                          setStaticQrImageUrl("")
                          flushStoreSave({ staticQrImageUrl: "" }, false)
                        }}
                      >
                        Remove
                      </Button>
                    ) : null}
                  </>
                }
              />
              <div className="flex justify-center px-4 py-4 sm:px-5">
                {toSafeMediaUrl(staticQrImageUrl) ? (
                  <div className="w-full max-w-xs overflow-hidden rounded-lg bg-text-white p-2 ring-1 ring-inset ring-border">
                    <LightboxImage
                      src={toSafeMediaUrl(staticQrImageUrl) ?? ""}
                      alt="Uploaded store payment QR"
                      fill
                      surface="light"
                      buttonClassName="aspect-[3/4] w-full rounded-md"
                      className="object-contain"
                    />
                  </div>
                ) : (
                  <EmptyState
                    size="inline"
                    title="No static QR uploaded yet"
                    description="Upload a bank QR image to preview what shoppers see at checkout."
                  />
                )}
              </div>
            </>
          ) : (
            <>
              <SettingsRow
                title="Bakong account ID"
                htmlFor="settings-bakong-id"
                description="Each order gets an exact-amount KHQR from this account."
                action={
                  <Input
                    id="settings-bakong-id"
                    aria-label="Bakong account ID"
                    placeholder="yourshop@aclb"
                    value={bakongAccountId}
                    onChange={(event) => {
                      const nextBakong = event.target.value
                      if (bakongError && nextBakong.trim().length <= 32) {
                        setBakongError(null)
                      }
                      setBakongAccountId(nextBakong)
                      scheduleStoreSave({ bakongAccountId: nextBakong })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    inputClassName="font-mono"
                    error={Boolean(bakongError)}
                    errorMessage={bakongError ?? undefined}
                    className={SETTINGS_CONTROL_CLASS}
                  />
                }
              />
              <SettingsRow
                title="Account info"
                htmlFor="settings-account-info"
                description="Optional. Phone or account number the bank expects."
                action={
                  <Input
                    id="settings-account-info"
                    aria-label="Account info"
                    placeholder="0964104230"
                    value={accountInformation}
                    onChange={(event) => {
                      const nextInfo = event.target.value
                      if (accountInfoError && nextInfo.trim().length <= 32) {
                        setAccountInfoError(null)
                      }
                      setAccountInformation(nextInfo)
                      scheduleStoreSave({ accountInformation: nextInfo })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    inputClassName="font-mono"
                    error={Boolean(accountInfoError)}
                    errorMessage={accountInfoError ?? undefined}
                    className={SETTINGS_CONTROL_CLASS}
                  />
                }
              />
              <SettingsRow
                title="Acquiring bank"
                htmlFor="settings-acquiring-bank"
                description="Optional. The bank name printed with the KHQR."
                action={
                  <Input
                    id="settings-acquiring-bank"
                    aria-label="Acquiring bank"
                    placeholder="ACLEDA"
                    value={acquiringBank}
                    onChange={(event) => {
                      const nextBank = event.target.value
                      if (acquiringBankError && nextBank.trim().length <= 32) {
                        setAcquiringBankError(null)
                      }
                      setAcquiringBank(nextBank)
                      scheduleStoreSave({ acquiringBank: nextBank })
                    }}
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    error={Boolean(acquiringBankError)}
                    errorMessage={acquiringBankError ?? undefined}
                    className={SETTINGS_CONTROL_CLASS}
                  />
                }
              />
              <div className="flex justify-center px-4 py-4 sm:px-5">
                <KhqrCard
                  merchantName={name || activeStore.name}
                  bakongAccountId={
                    bakongAccountId || activeStore.bakongAccountId
                  }
                  amountMinorUsd={650}
                  currency={storeCurrency}
                  orderNumber="HB-1042"
                />
              </div>
            </>
          )}
        </div>
      </SettingsGroup>

      <SettingsQrAccountsSection
        storeId={activeStore.id}
        defaultCurrency={storeCurrency}
        impersonationSessionId={impersonation?.id}
        readOnly={!canManageStore || Boolean(impersonation)}
      />

      <SettingsPaywaySection
        storeId={activeStore.id}
        impersonationSessionId={impersonation?.id}
        readOnly={!canManageStore || Boolean(impersonation)}
      />
    </div>
  )
}
