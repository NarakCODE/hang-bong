"use client"

import * as React from "react"
import { RiDeleteBinLine, RiUpload2Line } from "@remixicon/react"

import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { FileUpload } from "@workspace/ui/components/base/file-upload/file-upload"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import { cx } from "@workspace/ui/utils/cx"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { SettingsQrAccountsSection } from "@/components/dashboard/settings-qr-accounts-section"
import { useSettingsWorkspace } from "@/components/dashboard/settings-workspace-provider"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { toSafeMediaUrl } from "@/lib/media-url"

const QR_FILE_TYPES = ["jpg", "jpeg", "png", "webp"] as const
const MAX_QR_BYTES = 5 * 1024 * 1024

export default function SettingsPaymentsPage() {
  const {
    activeStore,
    locale,
    impersonation,
    canManageStore,
    storeUnavailable,
    settingsBusy,
    paymentMode,
    staticQrImageUrl,
    setStaticQrImageUrl,
    uploadingQr,
    uploadStaticQr,
    flushStoreSave,
  } = useSettingsWorkspace()
  const replaceInputRef = React.useRef<HTMLInputElement | null>(null)
  const [removeOpen, setRemoveOpen] = React.useState(false)

  if (storeUnavailable || !canManageStore) return null

  const isKm = locale === "km"
  const kmText = isKm ? "leading-relaxed" : undefined
  const qrUrl =
    paymentMode === "static_qr" ? toSafeMediaUrl(staticQrImageUrl) : null
  const bakongAccountId = activeStore.bakongAccountId.trim()
  const busy = uploadingQr || settingsBusy

  return (
    <div id="settings-payments" className="flex flex-col gap-6">
      <SettingsGroup
        title={isKm ? "KHQR របស់ហាង" : "Your payment QR"}
        footer={
          qrUrl || bakongAccountId
            ? undefined
            : isKm
              ? "មិនបង្ខំទេ។ បើគ្មាន QR អតិថិជនមិនអាចទូទាត់តាម KHQR បានទេ។"
              : "Optional. Without a QR, customers can't pay by KHQR at checkout."
        }
      >
        {qrUrl ? (
          <div className="flex flex-col gap-4 py-3 pe-3 sm:flex-row sm:items-center sm:gap-5">
            {/* White behind the code, also in dark mode, so phones can scan it. */}
            <div className="mx-auto w-44 shrink-0 overflow-hidden rounded-xl bg-white p-2 ring-1 ring-border-button-default ring-inset sm:mx-0 sm:w-36">
              <LightboxImage
                src={qrUrl}
                alt={isKm ? "QR ទូទាត់របស់ហាង" : "Your store's payment QR"}
                fill
                surface="light"
                buttonClassName="aspect-[3/4] w-full rounded-md"
                className="object-contain"
              />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <div className="flex flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cx("text-body-medium text-text-primary", kmText)}
                  >
                    {isKm ? "QR ធនាគាររបស់អ្នក" : "Bank QR image"}
                  </span>
                  <Chip variant="caption" color="lime">
                    {isKm ? "កំពុងប្រើ" : "In use"}
                  </Chip>
                </div>
                <p
                  className={cx(
                    "max-w-prose text-body-2-regular text-text-secondary",
                    kmText
                  )}
                >
                  {isKm
                    ? "អតិថិជនស្កេន QR នេះ បញ្ចូលចំនួនទឹកប្រាក់ រួចផ្ញើបង្កាន់ដៃ ដើម្បីឱ្យអ្នកពិនិត្យ។"
                    : "Customers scan it, enter the order total, then send their transfer slip for you to check."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={replaceInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  aria-label={
                    isKm ? "ជ្រើសរូបភាព QR ថ្មី" : "Choose a new QR image"
                  }
                  className="hidden"
                  onChange={(event) => {
                    const files = Array.from(event.target.files ?? [])
                    event.target.value = ""
                    void uploadStaticQr(files)
                  }}
                />
                <LoadingButton
                  variant="secondary"
                  size="small"
                  leadingIcon={RiUpload2Line}
                  isLoading={uploadingQr}
                  type="button"
                  disabled={busy}
                  onClick={() => replaceInputRef.current?.click()}
                >
                  {isKm ? "ប្តូររូបភាព" : "Replace"}
                </LoadingButton>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiDeleteBinLine}
                  type="button"
                  disabled={busy}
                  onClick={() => setRemoveOpen(true)}
                >
                  {isKm ? "លុបចេញ" : "Remove"}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 py-3 pe-3">
            <p
              className={cx(
                "max-w-prose text-body-2-regular text-text-secondary",
                kmText
              )}
            >
              {isKm
                ? "រក្សាទុករូបភាព KHQR ពីកម្មវិធីធនាគាររបស់អ្នក (ABA, ACLEDA, Wing…) រួចបង្ហោះនៅទីនេះ។ អតិថិជននឹងឃើញវាពេលទូទាត់។"
                : "Save the KHQR image from your bank app (ABA, ACLEDA, Wing and others) and upload it here. Customers see it at checkout."}
            </p>
            <FileUpload
              allowedExtensions={QR_FILE_TYPES}
              maxBytes={MAX_QR_BYTES}
              disabled={busy}
              onUpload={(files, { onProgress }) =>
                uploadStaticQr(files, onProgress)
              }
            />
          </div>
        )}
        {bakongAccountId && !qrUrl ? (
          <SettingsRow
            title={isKm ? "គណនី Bakong" : "Bakong account"}
            description={
              isKm
                ? "ការបញ្ជាទិញនៅតែប្រើ KHQR ពីគណនីនេះ រហូតដល់អ្នកបង្ហោះ QR ផ្ទាល់ខ្លួន។"
                : "Orders keep using KHQR codes from this account until you upload your own QR."
            }
            action={
              <span className="truncate font-mono text-body-regular text-text-secondary">
                {bakongAccountId}
              </span>
            }
          />
        ) : null}
      </SettingsGroup>

      <SettingsQrAccountsSection
        storeId={activeStore.id}
        impersonationSessionId={impersonation?.id}
        readOnly={!canManageStore || Boolean(impersonation)}
      />

      <ConfirmModal
        variant="danger"
        isOpen={removeOpen}
        onOpenChange={setRemoveOpen}
        title={isKm ? "លុប QR ទូទាត់?" : "Remove payment QR?"}
        description={
          bakongAccountId
            ? isKm
              ? `ការបញ្ជាទិញថ្មីនឹងប្រើ KHQR ពីគណនី Bakong ${bakongAccountId} វិញ។`
              : `New orders will go back to KHQR codes from your Bakong account ${bakongAccountId}.`
            : isKm
              ? "អតិថិជននឹងមិនអាចទូទាត់តាម KHQR បានទេ រហូតដល់អ្នកបង្ហោះ QR ថ្មី។"
              : "Customers won't be able to pay by KHQR until you upload another one."
        }
        confirmLabel={isKm ? "លុបចេញ" : "Remove"}
        cancelLabel={isKm ? "រក្សាទុក" : "Keep"}
        onConfirm={() => {
          setStaticQrImageUrl("")
          flushStoreSave({ staticQrImageUrl: "" }, false)
          setRemoveOpen(false)
        }}
      />
    </div>
  )
}
