"use client"

import { RiDeleteBinLine, RiUpload2Line } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Input } from "@workspace/ui/components/base/input/input"
import { KhqrCard } from "@/components/dashboard/khqr-card"
import {
  SETTINGS_CONTROL_CLASS,
  SETTINGS_DROPDOWN_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { SettingsQrAccountsSection } from "@/components/dashboard/settings-qr-accounts-section"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { PAYMENT_MODE_LABELS, type PaymentMode } from "@/lib/hangbong-types"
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
                <Chip
                  variant="caption"
                  color={
                    activeStore.kycStatus === "verified" ? "lime" : "yellow"
                  }
                >
                  {activeStore.kycStatus === "verified"
                    ? "KYC verified"
                    : "KYC pending"}
                </Chip>
              ) : null}
            </span>
          }
          action={
            <Select
              aria-label="KHQR payment mode"
              className={SETTINGS_DROPDOWN_CLASS}
              selectedKey={paymentMode}
              onSelectionChange={(key) => {
                const next = String(key)
                const nextMode = next as PaymentMode
                setPaymentMode(nextMode)
                flushStoreSave({ paymentMode: nextMode }, false)
              }}
            >
              {PAYMENT_MODES.map((mode) => (
                <SelectItem
                  id={mode}
                  key={mode}
                  textValue={PAYMENT_MODE_LABELS[mode].title}
                >
                  {PAYMENT_MODE_LABELS[mode].title}
                </SelectItem>
              ))}
            </Select>
          }
        />

        <div
          key={paymentMode === "static_qr" ? "static-qr" : "bakong-account"}
          className="divide-y divide-separator-border transition-[opacity,transform,filter] duration-150 ease-out motion-reduce:transition-none starting:translate-y-1 starting:opacity-0 starting:blur-xs motion-reduce:starting:translate-y-0"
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
                    <LoadingButton
                      variant="secondary"
                      size="small"
                      leadingIcon={RiUpload2Line}
                      isLoading={uploadingQr}
                      type="button"
                      disabled={settingsBusy}
                      onClick={() => qrFileInputRef.current?.click()}
                    >
                      {staticQrImageUrl
                        ? "Replace QR image"
                        : "Upload QR image"}
                    </LoadingButton>
                    {staticQrImageUrl ? (
                      <Button
                        variant="secondary"
                        size="small"
                        leadingIcon={RiDeleteBinLine}
                        type="button"
                        disabled={uploadingQr || settingsBusy}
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
                  <div className="w-full max-w-xs overflow-hidden rounded-lg bg-text-white p-2 ring-1 ring-border-button-default ring-inset">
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
                    figure="drop-files"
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
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    errorMessage={bakongError ?? undefined}
                    className={SETTINGS_CONTROL_CLASS}
                    onChange={(value) => {
                      const nextBakong = value
                      if (bakongError && nextBakong.trim().length <= 32) {
                        setBakongError(null)
                      }
                      setBakongAccountId(nextBakong)
                      scheduleStoreSave({ bakongAccountId: nextBakong })
                    }}
                    isInvalid={Boolean(bakongError)}
                    validationBehavior="aria"
                    inputClassName="font-mono"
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
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    errorMessage={accountInfoError ?? undefined}
                    className={SETTINGS_CONTROL_CLASS}
                    onChange={(value) => {
                      const nextInfo = value
                      if (accountInfoError && nextInfo.trim().length <= 32) {
                        setAccountInfoError(null)
                      }
                      setAccountInformation(nextInfo)
                      scheduleStoreSave({ accountInformation: nextInfo })
                    }}
                    isInvalid={Boolean(accountInfoError)}
                    validationBehavior="aria"
                    inputClassName="font-mono"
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
                    onBlur={() => flushStoreSave()}
                    onKeyDown={handleFieldKeyDown}
                    errorMessage={acquiringBankError ?? undefined}
                    className={SETTINGS_CONTROL_CLASS}
                    onChange={(value) => {
                      const nextBank = value
                      if (acquiringBankError && nextBank.trim().length <= 32) {
                        setAcquiringBankError(null)
                      }
                      setAcquiringBank(nextBank)
                      scheduleStoreSave({ acquiringBank: nextBank })
                    }}
                    isInvalid={Boolean(acquiringBankError)}
                    validationBehavior="aria"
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
    </div>
  )
}
