"use client"

import * as React from "react"
import type { Currency, StoreQrAccountDto } from "@hangbong/contracts"
import {
  RiAddLine,
  RiDeleteBinLine,
  RiPencilLine,
  RiQrCodeLine,
  RiRefreshLine,
  RiStarLine,
  RiUpload2Line,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { Skeleton } from "@workspace/ui/components/base/skeleton/skeleton"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import { Chip } from "@workspace/ui/components/base/badges/chip"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { ConfirmModal } from "@workspace/ui/components/base/modal/confirm-modal"
import {
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
} from "@workspace/ui/components/base/modal/modal"
import { Input } from "@workspace/ui/components/base/input/input"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import { toast } from "@/lib/toast"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { SettingsGroup } from "@/components/dashboard/settings-group"
import {
  runServerAction,
  useInvalidateManualQrQueries,
  useStoreQrAccounts,
} from "@/hooks"
import {
  createStoreQrAccount,
  deleteStoreQrAccount,
  patchStoreQrAccount,
  uploadStoreQrAccountImage,
} from "@/lib/api/manual-qr"
import { toSafeMediaUrl } from "@/lib/media-url"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

const MAX_QR_FILE_BYTES = 5 * 1024 * 1024
const ACCEPTED_QR_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
])

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("Could not read file"))
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : ""
      const comma = result.indexOf(",")
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.readAsDataURL(file)
  })
}

interface SettingsQrAccountsSectionProps {
  storeId: string
  defaultCurrency: Currency
  impersonationSessionId?: string
  readOnly?: boolean
}

export function SettingsQrAccountsSection({
  storeId,
  defaultCurrency,
  impersonationSessionId,
  readOnly = false,
}: SettingsQrAccountsSectionProps) {
  const qrQuery = useStoreQrAccounts(storeId, { impersonationSessionId })
  const invalidateQr = useInvalidateManualQrQueries(storeId, {
    impersonationSessionId,
  })
  const accounts = qrQuery.data ?? []

  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [editingAccount, setEditingAccount] =
    React.useState<StoreQrAccountDto | null>(null)
  const [archiveTarget, setArchiveTarget] =
    React.useState<StoreQrAccountDto | null>(null)
  const [archiving, setArchiving] = React.useState(false)
  const [busyId, setBusyId] = React.useState<string | null>(null)

  const openCreate = () => {
    setEditingAccount(null)
    setDialogOpen(true)
  }

  const openEdit = (account: StoreQrAccountDto) => {
    setEditingAccount(account)
    setDialogOpen(true)
  }

  const handleSetDefault = async (account: StoreQrAccountDto) => {
    if (readOnly || busyId) return
    setBusyId(account.id)
    try {
      const res = await runServerAction(() =>
        patchStoreQrAccount(
          storeId,
          account.id,
          { isDefault: true, active: true },
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        toast.error(res.message)
        return
      }
      await invalidateQr()
      toast.success(`${account.bankName} (${account.currency}) set as default`)
    } finally {
      setBusyId(null)
    }
  }

  const handleToggleActive = async (
    account: StoreQrAccountDto,
    nextActive: boolean
  ) => {
    if (readOnly || busyId) return
    setBusyId(account.id)
    try {
      const res = await runServerAction(() =>
        patchStoreQrAccount(
          storeId,
          account.id,
          { active: nextActive },
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        toast.error(res.message)
        return
      }
      await invalidateQr()
      toast.success(nextActive ? "Bank QR enabled" : "Bank QR paused")
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmArchive = async () => {
    if (!archiveTarget || archiving) return
    setArchiving(true)
    try {
      const res = await runServerAction(() =>
        deleteStoreQrAccount(
          storeId,
          archiveTarget.id,
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        toast.error(res.message)
        return
      }
      await invalidateQr()
      toast.success(`${archiveTarget.bankName} QR archived`)
      setArchiveTarget(null)
    } finally {
      setArchiving(false)
    }
  }

  return (
    <>
      <SettingsGroup
        title="Manual bank QR accounts"
        action={
          !readOnly ? (
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiAddLine}
              type="button"
              onClick={openCreate}
            >
              Add bank QR
            </Button>
          ) : undefined
        }
      >
        {qrQuery.loading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading bank QR accounts"
            className="divide-y divide-separator-border"
          >
            {Array.from({ length: 2 }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 px-4 py-3.5 sm:px-5 sm:py-4"
              >
                <Skeleton
                  className="rounded-lg"
                  style={{ width: "64px", height: "64px" }}
                />
                <div className="flex flex-1 flex-col gap-1.5">
                  <Skeleton style={{ width: "180px", height: "16px" }} />
                  <Skeleton style={{ width: "240px", height: "14px" }} />
                </div>
              </div>
            ))}
          </div>
        ) : qrQuery.error ? (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
            <span className="text-body-regular text-text-error-primary">
              Could not load bank QR accounts.
            </span>
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiRefreshLine}
              isLoading={qrQuery.refreshing}
              type="button"
              onClick={() => void qrQuery.refresh()}
            >
              Retry
            </LoadingButton>
          </div>
        ) : accounts.length === 0 ? (
          <div className="px-4 py-6 sm:px-5">
            <EmptyState
              figure="drop-files"
              size="inline"
              title="No manual bank QR accounts yet"
              description="Upload your reusable bank QR so staff can send exact-amount payment cards in Inbox, Telegram, and checkout."
            />
          </div>
        ) : (
          accounts.map((account) => {
            const safeUrl = toSafeMediaUrl(account.qrImageUrl)
            const isBusy = busyId === account.id
            return (
              <div
                key={account.id}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-5 sm:py-4"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-1.5 ring-1 ring-border-button-default ring-inset">
                    {safeUrl ? (
                      <LightboxImage
                        src={safeUrl}
                        alt={`${account.bankName} QR code`}
                        width={64}
                        height={64}
                        surface="light"
                        buttonClassName="size-full"
                        className="size-full object-contain"
                      />
                    ) : (
                      <RiQrCodeLine
                        aria-hidden="true"
                        className="size-6 text-black"
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-body-medium text-text-primary">
                        {account.bankName}
                      </span>
                      <Chip variant="caption" color="soft">
                        {account.currency}
                      </Chip>
                      {account.isDefault ? (
                        <Chip variant="caption" color="blue">
                          Default
                        </Chip>
                      ) : null}
                      {!account.active ? (
                        <Chip variant="caption" color="yellow">
                          Paused
                        </Chip>
                      ) : null}
                    </div>
                    <span className="truncate text-body-2-regular text-text-secondary">
                      {account.accountName}
                      {account.accountNumberMasked
                        ? ` · ${account.accountNumberMasked}`
                        : ""}
                    </span>
                    {account.instructions ? (
                      <span className="line-clamp-1 text-caption-1-regular text-text-tertiary">
                        {account.instructions}
                      </span>
                    ) : null}
                  </div>
                </div>

                {!readOnly ? (
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
                    {!account.isDefault ? (
                      <LoadingButton
                        variant="secondary"
                        size="xs"
                        leadingIcon={RiStarLine}
                        isLoading={isBusy}
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void handleSetDefault(account)}
                      >
                        Set default
                      </LoadingButton>
                    ) : null}
                    <Switch
                      aria-label={`Toggle ${account.bankName} ${account.currency} QR`}
                      isSelected={account.active}
                      onChange={(checked) =>
                        void handleToggleActive(account, checked)
                      }
                      isDisabled={Boolean(busyId)}
                    />
                    <IconButton
                      icon={RiPencilLine}
                      type="button"
                      aria-label={`Edit ${account.bankName} QR`}
                      disabled={Boolean(busyId)}
                      onClick={() => openEdit(account)}
                    />
                    <IconButton
                      icon={RiDeleteBinLine}
                      type="button"
                      aria-label={`Archive ${account.bankName} QR`}
                      disabled={Boolean(busyId)}
                      onClick={() => setArchiveTarget(account)}
                    />
                  </div>
                ) : null}
              </div>
            )
          })
        )}
      </SettingsGroup>

      <QrAccountEditorDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        storeId={storeId}
        defaultCurrency={defaultCurrency}
        impersonationSessionId={impersonationSessionId}
        account={editingAccount}
        onSaved={async () => {
          await invalidateQr()
          setDialogOpen(false)
        }}
      />

      <ConfirmModal
        variant="danger"
        isOpen={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open && !archiving) setArchiveTarget(null)
        }}
        title="Archive bank QR account"
        description={
          archiveTarget
            ? `Archive ${archiveTarget.bankName} (${archiveTarget.accountName})? Existing orders keep their payment snapshot, and this QR will no longer appear for new orders.`
            : ""
        }
        confirmLabel="Archive QR"
        isLoading={archiving}
        onConfirm={handleConfirmArchive}
      />
    </>
  )
}

function QrAccountEditorDialog({
  open,
  onOpenChange,
  storeId,
  defaultCurrency,
  impersonationSessionId,
  account,
  onSaved,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  storeId: string
  defaultCurrency: Currency
  impersonationSessionId?: string
  account: StoreQrAccountDto | null
  onSaved: () => Promise<void>
}) {
  const [saving, setSaving] = React.useState(false)
  const handleOpenChange = (next: boolean) => {
    if (!next && saving) return
    onOpenChange(next)
  }

  return (
    <Modal isOpen={open} onOpenChange={handleOpenChange}>
      {open ? (
        <QrAccountEditorForm
          key={account?.id ?? "new"}
          storeId={storeId}
          defaultCurrency={defaultCurrency}
          impersonationSessionId={impersonationSessionId}
          account={account}
          saving={saving}
          setSaving={setSaving}
          onClose={() => handleOpenChange(false)}
          onSaved={onSaved}
        />
      ) : null}
    </Modal>
  )
}

function QrAccountEditorForm({
  storeId,
  defaultCurrency,
  impersonationSessionId,
  account,
  saving,
  setSaving,
  onClose,
  onSaved,
}: {
  storeId: string
  defaultCurrency: Currency
  impersonationSessionId?: string
  account: StoreQrAccountDto | null
  saving: boolean
  setSaving: React.Dispatch<React.SetStateAction<boolean>>
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const [bankName, setBankName] = React.useState(account?.bankName ?? "")
  const [accountName, setAccountName] = React.useState(
    account?.accountName ?? ""
  )
  const [accountNumberMasked, setAccountNumberMasked] = React.useState(
    account?.accountNumberMasked ?? ""
  )
  const [currency, setCurrency] = React.useState<Currency>(
    account?.currency ?? defaultCurrency
  )
  const [qrImageUrl, setQrImageUrl] = React.useState(account?.qrImageUrl ?? "")
  const [instructions, setInstructions] = React.useState(
    account?.instructions ?? ""
  )
  const [isDefault, setIsDefault] = React.useState(account?.isDefault ?? false)
  const [uploading, setUploading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const fileInputRef = React.useRef<HTMLInputElement | null>(null)

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    if (!ACCEPTED_QR_TYPES.has(file.type)) {
      setError("Upload a PNG, JPEG, or WebP image.")
      return
    }
    if (file.size > MAX_QR_FILE_BYTES) {
      setError("QR image must be 5 MB or smaller.")
      return
    }
    setError(null)
    setUploading(true)
    try {
      const base64 = await readFileAsBase64(file)
      const res = await runServerAction(() =>
        uploadStoreQrAccountImage(
          storeId,
          {
            imageBase64: base64,
            contentType: file.type as
              | "image/png"
              | "image/jpeg"
              | "image/webp"
              | "image/gif"
              | "image/avif"
              | "image/heic"
              | "image/heif",
          },
          impersonationSessionId ? { impersonationSessionId } : undefined
        )
      )
      if (!res.ok) {
        setError(res.message)
        return
      }
      setQrImageUrl(res.data.url)
      toast.success("QR image uploaded")
    } catch {
      setError("Could not read selected image.")
    } finally {
      setUploading(false)
    }
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (saving || uploading) return
    if (!bankName.trim()) {
      setError("Enter a bank name (for example ABA Bank or ACLEDA).")
      return
    }
    if (!accountName.trim()) {
      setError("Enter the account holder name.")
      return
    }
    if (!qrImageUrl.trim()) {
      setError("Upload your bank QR image first.")
      return
    }

    setError(null)
    setSaving(true)
    try {
      const payload = {
        bankName: bankName.trim(),
        accountName: accountName.trim(),
        accountNumberMasked: accountNumberMasked.trim() || null,
        currency,
        qrImageUrl: qrImageUrl.trim(),
        instructions: instructions.trim(),
        isDefault,
      }
      const call = impersonationSessionId
        ? { impersonationSessionId }
        : undefined
      const res = await runServerAction(() =>
        account
          ? patchStoreQrAccount(storeId, account.id, payload, call)
          : createStoreQrAccount(storeId, payload, call)
      )
      if (!res.ok) {
        setError(res.message)
        return
      }
      toast.success(account ? "Bank QR updated" : "Bank QR added")
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  const safePreview = toSafeMediaUrl(qrImageUrl)

  return (
    <>
      <ModalHeader
        title={account ? "Edit bank QR account" : "Add bank QR account"}
        description="Customers see this QR card, bank details, and transfer instructions when paying orders manually."
      />

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <ModalBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white p-2 ring-1 ring-border-button-default ring-inset">
              {safePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safePreview}
                  alt="Bank QR preview"
                  className="block size-full object-contain"
                />
              ) : (
                <RiQrCodeLine
                  aria-hidden="true"
                  className="size-8 text-black"
                />
              )}
            </div>
            <div className="flex flex-col gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(event) => void handleFileChange(event)}
              />
              <LoadingButton
                variant="secondary"
                size="small"
                leadingIcon={RiUpload2Line}
                isLoading={uploading}
                type="button"
                disabled={saving || uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {qrImageUrl ? "Replace QR image" : "Upload QR image"}
              </LoadingButton>
              <span className="text-caption-1-regular text-text-tertiary">
                PNG, JPEG, or WebP up to 5 MB. Keep QR dark-on-white for fast
                scanning.
              </span>
            </div>
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Bank name"
              placeholder="ABA Bank"
              value={bankName}
              isRequired
              onChange={(value) => setBankName(value)}
            />
            <Input
              label="Account name"
              placeholder="SOKHA COFFEE SHOP"
              value={accountName}
              isRequired
              onChange={(value) => setAccountName(value)}
            />
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Masked account number (optional)"
              placeholder="*** 458 910"
              value={accountNumberMasked}
              onChange={(value) => setAccountNumberMasked(value)}
            />
            <div className="flex flex-col gap-2">
              <label
                htmlFor="qr-currency"
                className="w-max text-body-medium text-text-primary select-none"
              >
                Currency
              </label>
              <Select
                aria-label="QR currency"
                selectedKey={currency}
                onSelectionChange={(key) => {
                  const next = String(key)
                  setCurrency(next as Currency)
                }}
              >
                <SelectItem id="USD">USD ($)</SelectItem>
                <SelectItem id="KHR">KHR (៛)</SelectItem>
              </Select>
            </div>
          </div>

          <Textarea
            id="qr-instructions"
            label="Payment instructions (optional)"
            rows={2}
            placeholder="Include your order number in the transfer remark and send the screenshot."
            value={instructions}
            onChange={(value) => setInstructions(value)}
          />

          <div className="flex items-center justify-between gap-3 rounded-lg bg-background-secondary-default px-3 py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-body-medium text-text-primary">
                Default for {currency}
              </span>
              <span className="text-caption-1-regular text-text-secondary">
                Preselect this QR when sending payment cards in {currency}.
              </span>
            </div>
            <Switch
              aria-label={`Set as default for ${currency}`}
              isSelected={isDefault}
              onChange={setIsDefault}
            />
          </div>

          {error ? (
            <p className="text-body-2-regular text-text-error-primary">
              {error}
            </p>
          ) : null}
        </ModalBody>

        <ModalFooter>
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={saving || uploading}
            onClick={onClose}
          >
            Cancel
          </Button>
          <LoadingButton
            size="small"
            leadingIcon={RiQrCodeLine}
            isLoading={saving}
            type="submit"
            disabled={saving || uploading}
          >
            {account ? "Save changes" : "Save bank QR"}
          </LoadingButton>
        </ModalFooter>
      </form>
    </>
  )
}
