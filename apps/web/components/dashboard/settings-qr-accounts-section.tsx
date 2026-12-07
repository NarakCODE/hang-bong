"use client"

import * as React from "react"
import type { Currency, StoreQrAccountDto } from "@hangbong/contracts"
import {
  QrCodeIcon,
  UploadIcon,
} from "lucide-react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/ui/dialog"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { Skeleton, SkeletonGroup } from "@workspace/ui/components/ui/skeleton"
import { Switch } from "@workspace/ui/components/ui/switch"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { toast } from "@workspace/ui/components/ui/toast"
import { LightboxImage } from "@/components/ui/image-lightbox"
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
import { HugeiconsIcon } from "@hugeicons/react";
import { EditIcon, Add01Icon, StarIcon, Delete02Icon } from "@hugeicons/core-free-icons";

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
        toast.error({ heading: res.message })
        return
      }
      await invalidateQr()
      toast.success({
        heading: `${account.bankName} (${account.currency}) set as default`,
      })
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
        toast.error({ heading: res.message })
        return
      }
      await invalidateQr()
      toast.success({
        heading: nextActive ? "Bank QR enabled" : "Bank QR paused",
      })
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
        toast.error({ heading: res.message })
        return
      }
      await invalidateQr()
      toast.success({ heading: `${archiveTarget.bankName} QR archived` })
      setArchiveTarget(null)
    } finally {
      setArchiving(false)
    }
  }

  return (
    <section className="flex flex-col gap-3 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-body-regular-medium text-text-primary">
            Manual bank QR accounts
          </h2>
          <p className="text-body-mini-regular text-text-secondary">
            Upload reusable ABA, ACLEDA, Wing, or KHQR bank codes to send with
            exact order amounts in chat and checkout.
          </p>
        </div>
        {!readOnly ? (
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
            onClick={openCreate}
          >
            Add bank QR
          </Button>
        ) : null}
      </div>

      {qrQuery.loading ? (
        <SkeletonGroup
          label="Loading bank QR accounts"
          className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary"
        >
          {Array.from({ length: 2 }).map((_, idx) => (
            <div key={idx} className="flex items-center gap-3 p-4">
              <Skeleton width="64px" height="64px" className="rounded-lg" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton width="180px" height="16px" />
                <Skeleton width="240px" height="14px" />
              </div>
            </div>
          ))}
        </SkeletonGroup>
      ) : qrQuery.error ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-border bg-red-muted-fill px-4 py-3">
          <span className="text-body-small-regular text-red-emphasis">
            Could not load bank QR accounts.
          </span>
          <Button
            type="button"
            mode="secondary"
            size="small"
            iconStart="refresh"
            loading={{ isLoading: qrQuery.refreshing }}
            onClick={() => void qrQuery.refresh()}
          >
            Retry
          </Button>
        </div>
      ) : accounts.length === 0 ? (
        <div className="rounded-xl border border-border-gray bg-bg-primary p-4">
          <EmptyState
            size="inline"
            icon="qr-code"
            title="No manual bank QR accounts yet"
            description="Upload your reusable bank QR so staff can send exact-amount payment cards in Inbox, Telegram, and checkout."
            action={
              !readOnly ? (
                <Button
                  type="button"
                  mode="secondary"
                  size="small"
                  iconStart={<HugeiconsIcon icon={Add01Icon} strokeWidth={2} aria-hidden="true" />}
                  onClick={openCreate}
                >
                  Add bank QR
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="divide-y divide-border-gray rounded-xl border border-border-gray bg-bg-primary">
          {accounts.map((account) => {
            const safeUrl = toSafeMediaUrl(account.qrImageUrl)
            const isBusy = busyId === account.id
            return (
              <div
                key={account.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-text-white p-1.5 ring-1 ring-inset ring-border">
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
                      <QrCodeIcon
                        aria-hidden="true"
                        className="size-6 text-text-black"
                      />
                    )}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-body-small-medium text-text-primary">
                        {account.bankName}
                      </span>
                      <Badge
                        title={account.currency}
                        type="gray"
                        size="micro"
                      />
                      {account.isDefault ? (
                        <Badge title="Default" type="blue" size="micro" />
                      ) : null}
                      {!account.active ? (
                        <Badge title="Paused" type="amber" size="micro" />
                      ) : null}
                    </div>
                    <span className="truncate text-body-mini-regular text-text-secondary">
                      {account.accountName}
                      {account.accountNumberMasked
                        ? ` · ${account.accountNumberMasked}`
                        : ""}
                    </span>
                    {account.instructions ? (
                      <span className="line-clamp-1 text-body-micro-regular text-text-tertiary">
                        {account.instructions}
                      </span>
                    ) : null}
                  </div>
                </div>

                {!readOnly ? (
                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    {!account.isDefault ? (
                      <Button
                        type="button"
                        mode="ghost"
                        size="micro"
                        iconStart={<HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden="true" />}
                        loading={{ isLoading: isBusy }}
                        disabled={Boolean(busyId)}
                        onClick={() => void handleSetDefault(account)}
                      >
                        Set default
                      </Button>
                    ) : null}
                    <Switch
                      checked={account.active}
                      disabled={Boolean(busyId)}
                      aria-label={`Toggle ${account.bankName} ${account.currency} QR`}
                      onCheckedChange={(checked) =>
                        void handleToggleActive(account, checked)
                      }
                    />
                    <Button
                      type="button"
                      mode="ghost"
                      size="icon-sm"
                      aria-label={`Edit ${account.bankName} QR`}
                      disabled={Boolean(busyId)}
                      onClick={() => openEdit(account)}
                    >
                      <HugeiconsIcon icon={EditIcon} strokeWidth={2} aria-hidden="true" className="size-4" />
                    </Button>
                    <Button
                      type="button"
                      mode="ghost"
                      size="icon-sm"
                      aria-label={`Archive ${account.bankName} QR`}
                      disabled={Boolean(busyId)}
                      onClick={() => setArchiveTarget(account)}
                    >
                      <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" className="size-4 text-red-emphasis" />
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}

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

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(open) => {
          if (!open && !archiving) setArchiveTarget(null)
        }}
        variant="destructive"
        title="Archive bank QR account"
        description={
          archiveTarget
            ? `Archive ${archiveTarget.bankName} (${archiveTarget.accountName})? Existing orders keep their payment snapshot, and this QR will no longer appear for new orders.`
            : ""
        }
        confirmText="Archive QR"
        isLoading={archiving}
        onConfirm={handleConfirmArchive}
      />
    </section>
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
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        variant="structured"
        size="md"
        contentPadding="regions"
        hasAccessibleTitle
        hasAccessibleDescription
      >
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
      </DialogContent>
    </Dialog>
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
      toast.success({ heading: "QR image uploaded" })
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
      toast.success({
        heading: account ? "Bank QR updated" : "Bank QR added",
      })
      await onSaved()
    } finally {
      setSaving(false)
    }
  }

  const safePreview = toSafeMediaUrl(qrImageUrl)

  return (
    <>
      <DialogHeader divider>
        <div className="flex items-start justify-between gap-3">
          <DialogTitle>
            {account ? "Edit bank QR account" : "Add bank QR account"}
          </DialogTitle>
          <DialogCloseButton disabled={saving || uploading} />
        </div>
        <DialogDescription>
          Customers see this QR card, bank details, and transfer instructions
          when paying orders manually.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
        <DialogBody className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-text-white p-2 ring-1 ring-inset ring-border">
              {safePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safePreview}
                  alt="Bank QR preview"
                  className="block size-full object-contain"
                />
              ) : (
                <QrCodeIcon
                  aria-hidden="true"
                  className="size-8 text-text-black"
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
              <Button
                type="button"
                mode="secondary"
                size="small"
                iconStart={<UploadIcon aria-hidden="true" />}
                loading={{ isLoading: uploading }}
                disabled={saving || uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                {qrImageUrl ? "Replace QR image" : "Upload QR image"}
              </Button>
              <span className="text-body-micro-regular text-text-tertiary">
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
              onChange={(event) => setBankName(event.target.value)}
              required
              reserveFeedbackSpace
            />
            <Input
              label="Account name"
              placeholder="SOKHA COFFEE SHOP"
              value={accountName}
              onChange={(event) => setAccountName(event.target.value)}
              required
              reserveFeedbackSpace
            />
          </div>

          <div className="grid items-start gap-3 sm:grid-cols-2">
            <Input
              label="Masked account number (optional)"
              placeholder="*** 458 910"
              value={accountNumberMasked}
              onChange={(event) => setAccountNumberMasked(event.target.value)}
              reserveFeedbackSpace
            />
            <div className="flex flex-col gap-1.5">
              <span className="text-body-mini-medium text-text-secondary">
                Currency
              </span>
              <Dropdown.Root>
                <Dropdown.Trigger
                  fullSizeAndButtonWithChevronToTheRight
                  size="small"
                  aria-label="QR currency"
                >
                  {currency === "KHR" ? "KHR (៛)" : "USD ($)"}
                </Dropdown.Trigger>
                <Dropdown.Content align="start" fullWidth>
                  <Dropdown.RadioGroup
                    value={currency}
                    onValueChange={(next) => setCurrency(next as Currency)}
                  >
                    <Dropdown.RadioItem value="USD" className="transition-none">
                      USD ($)
                    </Dropdown.RadioItem>
                    <Dropdown.RadioItem value="KHR" className="transition-none">
                      KHR (៛)
                    </Dropdown.RadioItem>
                  </Dropdown.RadioGroup>
                </Dropdown.Content>
              </Dropdown.Root>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="qr-instructions"
              className="text-body-mini-medium text-text-secondary"
            >
              Payment instructions (optional)
            </label>
            <Textarea
              id="qr-instructions"
              rows={2}
              placeholder="Include your order number in the transfer remark and send the screenshot."
              value={instructions}
              onChange={(event) => setInstructions(event.target.value)}
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-lg bg-bg-secondary px-3 py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-body-small-medium text-text-primary">
                Default for {currency}
              </span>
              <span className="text-body-micro-regular text-text-secondary">
                Preselect this QR when sending payment cards in {currency}.
              </span>
            </div>
            <Switch
              checked={isDefault}
              aria-label={`Set as default for ${currency}`}
              onCheckedChange={setIsDefault}
            />
          </div>

          {error ? (
            <p className="text-body-mini-regular text-red-emphasis">{error}</p>
          ) : null}
        </DialogBody>

        <DialogFooter divider>
          <Button
            type="button"
            mode="ghost"
            disabled={saving || uploading}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            mode="primary"
            iconStart={<QrCodeIcon aria-hidden="true" />}
            loading={{ isLoading: saving }}
            disabled={saving || uploading}
          >
            {account ? "Save changes" : "Save bank QR"}
          </Button>
        </DialogFooter>
      </form>
    </>
  )
}
