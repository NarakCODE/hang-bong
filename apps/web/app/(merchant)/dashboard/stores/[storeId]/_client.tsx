"use client"

import * as React from "react"
import { useParams, useRouter } from "next/navigation"
import type {
  BusinessType,
  StructuredLocationInputDto,
} from "@hangbong/contracts"
import { Copy01Icon, LinkSquare02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { ConfirmDialog } from "@workspace/ui/components/ui/confirm-dialog"
import { EmptyState } from "@workspace/ui/components/ui/empty-state"
import { Input } from "@workspace/ui/components/ui/input"
import { toast } from "@workspace/ui/components/ui/toast"
import { Tooltip } from "@workspace/ui/components/ui/tooltip"
import { useAccess } from "@/components/auth/access-provider"
import { DashboardSettingsSkeleton } from "@/components/dashboard/dashboard-skeletons"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { parseStoreSlug } from "@/components/dashboard/settings-workspace-provider"
import { StoreDetailsSections } from "@/components/dashboard/store-details-sections"
import { containsKhmer } from "@/components/inbox/inbox-utils"
import {
  runServerAction,
  useDeleteStore,
  useMyStores,
  useUpdateStoreBasics,
  useUploadProductImage,
} from "@/hooks"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { updateStorefront } from "@/lib/api/stores"
import { resolveClientAppOrigin } from "@/lib/app-url"
import {
  hasStorePermission,
  STORE_ROLE_META,
  type Currency,
} from "@/lib/hangbong-types"
import { useImpersonationSession } from "@/lib/impersonation-session"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { StoreMembership } from "@/lib/models/workspace"
import { useAppQueryClient } from "@/lib/query/hooks"
import { resetPrivateQueries } from "@/lib/query/invalidation"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import {
  areLocationDetailsEqual,
  normalizeLocationDetail,
} from "@/lib/settings-autosave"
import {
  canEditStoreBasics,
  storeRecordToMembership,
} from "@/lib/stores-management"
import { uploadValidatedImages } from "@/lib/upload-image"
import { cn } from "@/lib/utils"

interface StoreDraft {
  name: string
  slug: string
  currency: Currency
  supportHandle: string
}

function storeToDraft(store: StoreMembership): StoreDraft {
  return {
    name: store.name.trim(),
    slug: store.slug.trim().toLowerCase(),
    currency: store.currency,
    supportHandle: (store.supportHandle ?? "").trim().replace(/^@/, ""),
  }
}

export default function StoreDetailsPageClient() {
  const params = useParams<{ storeId: string }>()
  const rawStoreId = params.storeId ?? ""
  const access = useAccess()
  const impersonation = useImpersonationSession()
  const { locale } = useHangBong()
  const isKm = locale === "km"
  const isImpersonating = Boolean(impersonation)
  const principalId = access?.user.id ?? ""

  const myStoresQuery = useMyStores(principalId, !isImpersonating)
  const stores = myStoresQuery.data ?? access?.memberships ?? []
  const store = stores.find((item) => item.id === rawStoreId) ?? null
  const totalStores = stores.length

  if (!store && !isImpersonating && myStoresQuery.loading) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-6 pb-10 sm:px-6 md:pt-8">
        <DashboardSettingsSkeleton />
      </div>
    )
  }

  if (!store) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <EmptyState
          size="page"
          icon="no-results"
          title={isKm ? "រកមិនឃើញហាងទេ" : "Store not found"}
          description={
            isKm
              ? "ហាងនេះអាចត្រូវបានលុប ឬអ្នកមិនមានសិទ្ធិចូលប្រើ។"
              : "This store may have been deleted or you do not have access to it."
          }
          action={
            <Button mode="primary" href="/dashboard/stores">
              {isKm ? "ត្រឡប់ទៅបញ្ជីហាង" : "Back to stores"}
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <StoreDetailsEditor
      key={store.id}
      store={store}
      totalStores={totalStores}
    />
  )
}

function StoreDetailsEditor({
  store,
  totalStores,
}: {
  store: StoreMembership
  totalStores: number
}) {
  const router = useRouter()
  const queryClient = useAppQueryClient()
  const access = useAccess()
  const impersonation = useImpersonationSession()
  const { activeStore, locale, setActiveStoreId } = useHangBong()
  const isKm = locale === "km"
  const isImpersonating = Boolean(impersonation)
  const principalId = access?.user.id ?? ""
  const isCurrentActive = store.id === activeStore.id

  const canEdit = canEditStoreBasics(store.role, isImpersonating)
  const canEditCover =
    !isImpersonating &&
    hasStorePermission(store.role, "builder:edit") &&
    hasStorePermission(store.role, "catalog:edit")
  const canDelete =
    !isImpersonating && hasStorePermission(store.role, "settings:payment")

  const updateStoreMutation = useUpdateStoreBasics()
  const deleteStoreMutation = useDeleteStore()
  const uploadCoverMutation = useUploadProductImage(store.id)
  const autoSave = useSerializedAutoSave(500)

  const [name, setName] = React.useState(store.name)
  const [slug, setSlug] = React.useState(store.slug)
  const [businessType, setBusinessType] = React.useState<BusinessType>(
    store.businessType ?? "general_retail"
  )
  const [locationDetail, setLocationDetail] =
    React.useState<StructuredLocationInputDto | null>(
      normalizeLocationDetail(store.locationDetail)
    )
  const [currency, setCurrency] = React.useState<Currency>(store.currency)
  const [supportHandle, setSupportHandle] = React.useState(
    (store.supportHandle ?? "").replace(/^@/, "")
  )
  const [coverImageUrl, setCoverImageUrl] = React.useState<string | null>(
    store.uiConfig.coverImageUrl ?? null
  )
  const [savingCover, setSavingCover] = React.useState(false)
  const [saveStatus, setSaveStatus] = React.useState<
    "idle" | "saving" | "saved"
  >("idle")
  const [nameError, setNameError] = React.useState<string | null>(null)
  const [slugError, setSlugError] = React.useState<string | null>(null)
  const [supportHandleError, setSupportHandleError] = React.useState<
    string | null
  >(null)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = React.useState("")

  const lastAttemptedRef = React.useRef<StoreDraft>(storeToDraft(store))
  const lastLocationDetailRef = React.useRef<StructuredLocationInputDto | null>(
    normalizeLocationDetail(store.locationDetail)
  )
  const saveResetTimerRef = React.useRef<number | null>(null)

  React.useEffect(() => {
    return () => {
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current)
      }
    }
  }, [])

  const syncStoreCaches = React.useCallback(
    (updated: StoreMembership) => {
      access?.upsertStore(updated)
      if (principalId) {
        queryClient.setQueryData<StoreMembership[]>(
          queryKeys.myStores(principalId),
          (prev) =>
            prev
              ? prev.map((item) => (item.id === updated.id ? updated : item))
              : [updated]
        )
        void queryClient.invalidateQueries({
          queryKey: queryKeys.myStores(principalId),
        })
        if (updated.id === activeStore.id) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.store(
              createMerchantScope({
                principalId,
                storeId: updated.id,
                impersonationSessionId: impersonation?.id,
              })
            ),
          })
        }
      }
    },
    [access, activeStore.id, impersonation?.id, principalId, queryClient]
  )

  const markSaved = React.useCallback(() => {
    setSaveStatus("saved")
    if (saveResetTimerRef.current !== null) {
      window.clearTimeout(saveResetTimerRef.current)
    }
    saveResetTimerRef.current = window.setTimeout(() => {
      setSaveStatus("idle")
    }, 2500)
  }, [])

  const commitPatch = React.useCallback(
    async (
      patch: Parameters<typeof updateStoreMutation.mutate>[0]["patch"]
    ): Promise<boolean> => {
      if (!canEdit) return false
      if (saveResetTimerRef.current !== null) {
        window.clearTimeout(saveResetTimerRef.current)
        saveResetTimerRef.current = null
      }
      setSaveStatus("saving")
      const res = await updateStoreMutation.mutate({
        storeId: store.id,
        patch,
      })
      if (!res.ok) {
        setSaveStatus("idle")
        if (res.message.toLowerCase().includes("slug")) {
          setSlugError(res.message)
        } else {
          toast.error({
            heading: isKm ? "មិនអាចរក្សាទុកបានទេ" : "Could not save store",
            description: res.message,
          })
        }
        return false
      }
      const updated = storeRecordToMembership(res.data, store.role)
      syncStoreCaches(updated)
      markSaved()
      return true
    },
    [
      canEdit,
      isKm,
      markSaved,
      store.id,
      store.role,
      syncStoreCaches,
      updateStoreMutation,
    ]
  )

  const commitDraft = React.useCallback(
    async (rawDraft: StoreDraft, showErrors = false) => {
      if (!canEdit) return
      const prev = lastAttemptedRef.current
      const patch: Parameters<typeof updateStoreMutation.mutate>[0]["patch"] = {}
      const nextAttempted: StoreDraft = { ...prev }

      const trimmedName = rawDraft.name.trim()
      if (trimmedName.length >= 1 && trimmedName.length <= 80) {
        setNameError(null)
        if (trimmedName !== prev.name) {
          patch.name = trimmedName
          nextAttempted.name = trimmedName
        }
      } else if (showErrors) {
        setNameError(
          isKm
            ? "សូមបញ្ចូលឈ្មោះហាង (1–80 តួ)"
            : "Enter a store name (1–80 characters)."
        )
      }

      const normalizedSlug = parseStoreSlug(rawDraft.slug)
      if (normalizedSlug) {
        setSlugError(null)
        if (normalizedSlug !== prev.slug) {
          patch.slug = normalizedSlug
          nextAttempted.slug = normalizedSlug
        }
      } else if (showErrors) {
        setSlugError(
          isKm
            ? "ប្រើអក្សរឡាតាំងតូច លេខ និងសញ្ញាដក (-) 2–48 តួ"
            : "Use 2–48 lowercase letters, numbers, or hyphens."
        )
      }

      const normalizedHandle = rawDraft.supportHandle.trim().replace(/^@/, "")
      if (normalizedHandle.length <= 64) {
        setSupportHandleError(null)
        if (normalizedHandle !== prev.supportHandle) {
          patch.supportHandle = normalizedHandle || null
          nextAttempted.supportHandle = normalizedHandle
        }
      } else if (showErrors) {
        setSupportHandleError(
          isKm ? "ប្រើ 64 តួ ឬតិចជាងនេះ។" : "Use 64 characters or fewer."
        )
      }

      if (rawDraft.currency !== prev.currency) {
        patch.currency = rawDraft.currency
        nextAttempted.currency = rawDraft.currency
      }

      if (Object.keys(patch).length === 0) return
      lastAttemptedRef.current = nextAttempted
      const ok = await commitPatch(patch)
      if (!ok) {
        lastAttemptedRef.current = prev
      }
    },
    [canEdit, commitPatch, isKm, updateStoreMutation]
  )

  const currentDraft = (overrides?: Partial<StoreDraft>): StoreDraft => ({
    name: overrides?.name ?? name,
    slug: overrides?.slug ?? slug,
    currency: overrides?.currency ?? currency,
    supportHandle: overrides?.supportHandle ?? supportHandle,
  })

  const scheduleSave = (overrides?: Partial<StoreDraft>) => {
    const draft = currentDraft(overrides)
    autoSave.schedule(() => commitDraft(draft, true))
  }

  const flushSave = (overrides?: Partial<StoreDraft>, showErrors = true) => {
    const draft = currentDraft(overrides)
    autoSave.flush(() => commitDraft(draft, showErrors))
  }

  const handleBusinessTypeChange = async (next: BusinessType) => {
    if (!canEdit || next === businessType) return
    const previous = businessType
    setBusinessType(next)
    const ok = await commitPatch({ businessType: next })
    if (!ok) setBusinessType(previous)
  }

  const handleLocationCommit = async (
    nextRaw: StructuredLocationInputDto | null
  ) => {
    if (!canEdit) return
    const nextDetail = normalizeLocationDetail(nextRaw)
    if (areLocationDetailsEqual(nextDetail, lastLocationDetailRef.current)) {
      return
    }
    const prevDetail = lastLocationDetailRef.current
    lastLocationDetailRef.current = nextDetail
    const ok = await commitPatch({ locationDetail: nextDetail })
    if (!ok) {
      lastLocationDetailRef.current = prevDetail
    }
  }

  const saveCover = async (nextUrl: string | null): Promise<boolean> => {
    if (!canEditCover) return false
    setSavingCover(true)
    try {
      const res = await runServerAction(() =>
        updateStorefront(store.id, {
          ...store.uiConfig,
          coverImageUrl: nextUrl,
        })
      )
      if (!res.ok) {
        toast.error({
          heading: isKm ? "មិនអាចរក្សាទុករូបភាពបានទេ" : "Could not save cover",
          description: res.message,
        })
        return false
      }
      setCoverImageUrl(res.data.uiConfig.coverImageUrl ?? null)
      syncStoreCaches(storeRecordToMembership(res.data, store.role))
      return true
    } finally {
      setSavingCover(false)
    }
  }

  const handleUploadCoverFile = async (file: File): Promise<boolean> => {
    const uploaded = await uploadValidatedImages({
      files: [file],
      maxRemaining: 1,
      maxReachedMessage: "Select one cover image",
      upload: uploadCoverMutation.mutate,
    })
    const url = uploaded[0]
    if (!url) return false
    return saveCover(url)
  }

  const handleSwitchStore = () => {
    if (isCurrentActive) return
    if (access && !access.memberships.some((item) => item.id === store.id)) {
      access.upsertStore(store, { activate: true, notify: true })
    } else {
      setActiveStoreId(store.id)
    }
    toast.success({
      heading: isKm ? `បានប្តូរទៅ ${store.name}` : `Switched to ${store.name}`,
    })
    router.refresh()
  }

  const handleCopyStorefrontLink = () => {
    const url = `${resolveClientAppOrigin()}/s/${slug || store.slug}`
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url)
    }
    toast.success({
      heading: isKm ? "បានចម្លងតំណហាង" : `Copied ${url}`,
    })
  }

  const handleConfirmDelete = async () => {
    if (deleteStoreMutation.pending) return
    if (deleteConfirmText.trim() !== store.name) return
    const res = await deleteStoreMutation.mutate({ storeId: store.id })
    if (!res.ok) {
      toast.error({
        heading: isKm ? "មិនអាចលុបហាងបានទេ" : "Could not delete store",
        description: res.message,
      })
      return
    }
    if (isCurrentActive) {
      document.cookie = "hb_active_store=; Path=/; Max-Age=0; SameSite=Lax"
      resetPrivateQueries(queryClient)
    }
    access?.removeStore(store.id)
    if (principalId) {
      queryClient.setQueryData<StoreMembership[]>(
        queryKeys.myStores(principalId),
        (prev) => (prev ? prev.filter((item) => item.id !== store.id) : prev)
      )
      void queryClient.invalidateQueries({
        queryKey: queryKeys.myStores(principalId),
      })
    }
    setDeleteOpen(false)
    toast.success({
      heading: isKm ? `បានលុបហាង ${store.name}` : `Deleted ${store.name}`,
    })
    router.push(totalStores <= 1 ? "/onboarding" : "/dashboard/stores")
    router.refresh()
  }

  const saveStatusText =
    saveStatus === "saving"
      ? isKm
        ? "កំពុងរក្សាទុក..."
        : "Saving…"
      : saveStatus === "saved"
        ? isKm
          ? "បានរក្សាទុក"
          : "All changes saved"
        : ""

  return (
    <>
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 pt-6 pb-10 sm:px-6 md:pt-8 md:pb-12">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h1
              className={cn(
                "min-w-0 wrap-anywhere text-title-small-medium text-text-primary",
                containsKhmer(name || store.name) && "leading-relaxed"
              )}
            >
              {name || store.name}
            </h1>
            <div className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1">
              {isCurrentActive ? (
                <Badge title={isKm ? "កំពុងប្រើ" : "Active"} type="blue" size="micro" />
              ) : store.status === "draft" ? (
                <Badge title={isKm ? "ព្រាង" : "Draft"} type="gray" size="micro" />
              ) : null}
              <span className="text-body-mini-regular text-text-tertiary">
                {STORE_ROLE_META[store.role].label}
              </span>
              <span
                role="status"
                aria-live="polite"
                className={cn(
                  "text-body-mini-medium whitespace-nowrap text-text-secondary transition-opacity duration-150 ease-out motion-reduce:transition-none",
                  saveStatus === "idle" ? "opacity-0" : "opacity-100"
                )}
              >
                {saveStatusText ? `· ${saveStatusText}` : ""}
              </span>
            </div>
          </div>

          <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 sm:justify-end sm:pt-0.5">
            <Tooltip
              content={isKm ? "ចម្លងតំណហាង" : "Copy storefront link"}
              side="bottom"
            >
              <Button
                type="button"
                mode="ghost"
                size="icon"
                aria-label={isKm ? "ចម្លងតំណហាង" : "Copy storefront link"}
                onClick={handleCopyStorefrontLink}
                iconStart={
                  <HugeiconsIcon
                    icon={Copy01Icon}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                }
              />
            </Tooltip>
            <Button
              type="button"
              mode={isCurrentActive ? "secondary" : "ghost"}
              size="small"
              iconStart={
                <HugeiconsIcon
                  icon={LinkSquare02Icon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={() =>
                window.open(
                  `/s/${encodeURIComponent(slug || store.slug)}`,
                  "_blank",
                  "noopener,noreferrer"
                )
              }
            >
              {isKm ? "បើកហាង" : "Open storefront"}
            </Button>
            {!isCurrentActive ? (
              <Button
                type="button"
                mode="primary"
                size="small"
                onClick={handleSwitchStore}
              >
                {isKm ? "ប្តូរទៅហាងនេះ" : "Switch to store"}
              </Button>
            ) : null}
          </div>
        </header>

        {!canEdit ? (
          <p
            role="note"
            className="rounded-lg border border-amber-border bg-amber-muted-fill px-3.5 py-2.5 text-body-mini-regular text-amber-emphasis"
          >
            {isKm
              ? "គណនីរបស់អ្នកអាចមើលព័ត៌មានហាងនេះបានតែប៉ុណ្ណោះ។"
              : "Your current role or impersonation session is read-only for store settings."}
          </p>
        ) : null}

        <StoreDetailsSections
          key={store.id}
          idPrefix="store-details"
          locale={locale}
          storeNameFallback={store.name}
          coverImageUrl={coverImageUrl}
          logoUrl={toSafeMediaUrl(store.logoUrl)}
          canEdit={canEdit}
          canEditCover={canEditCover}
          savingCover={savingCover}
          canDelete={canDelete}
          name={name}
          nameError={nameError}
          slug={slug}
          slugError={slugError}
          businessType={businessType}
          businessTypeBusy={updateStoreMutation.pending}
          location={store.location ?? ""}
          locationDetail={locationDetail}
          currency={currency}
          supportHandle={supportHandle}
          supportHandleError={supportHandleError}
          onNameChange={(nextName) => {
            if (
              nameError &&
              nextName.trim().length > 0 &&
              nextName.trim().length <= 80
            ) {
              setNameError(null)
            }
            setName(nextName)
            scheduleSave({ name: nextName })
          }}
          onSlugChange={(nextSlug) => {
            if (slugError && parseStoreSlug(nextSlug)) {
              setSlugError(null)
            }
            setSlug(nextSlug)
            scheduleSave({ slug: nextSlug })
          }}
          onBusinessTypeChange={(next) => void handleBusinessTypeChange(next)}
          onLocationDetailChange={setLocationDetail}
          onLocationDetailCommit={(next) => void handleLocationCommit(next)}
          onSupportHandleChange={(nextHandle) => {
            if (
              supportHandleError &&
              nextHandle.trim().replace(/^@/, "").length <= 64
            ) {
              setSupportHandleError(null)
            }
            setSupportHandle(nextHandle)
            scheduleSave({ supportHandle: nextHandle })
          }}
          onCurrencyChange={(nextCurrency) => {
            setCurrency(nextCurrency)
            flushSave({ currency: nextCurrency }, false)
          }}
          onFieldBlur={() => flushSave()}
          onFieldKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault()
              flushSave()
            }
          }}
          onUploadCoverFile={handleUploadCoverFile}
          onRemoveCover={() => saveCover(null)}
          onDeleteStore={() => {
            setDeleteConfirmText("")
            setDeleteOpen(true)
          }}
        />
      </div>

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setDeleteOpen(false)
            setDeleteConfirmText("")
          }
        }}
        variant="destructive"
        title={
          isKm ? `លុបហាង ${store.name}?` : `Delete ${store.name}?`
        }
        description={
          isKm
            ? "សកម្មភាពនេះនឹងលុបទិន្នន័យហាង កាតាឡុក និងប្រវត្តិផ្សារភ្ជាប់ទាំងអស់ជាអចិន្ត្រៃយ៍។"
            : "This permanently removes the store workspace, catalog, and bot connection."
        }
        confirmText={isKm ? "លុបហាង" : "Delete store"}
        cancelText={isKm ? "បោះបង់" : "Cancel"}
        isLoading={deleteStoreMutation.pending}
        confirmDisabled={deleteConfirmText.trim() !== store.name}
        onConfirm={() => void handleConfirmDelete()}
      >
        <Input
          label={
            isKm
              ? `វាយ "${store.name}" ដើម្បីបញ្ជាក់`
              : `Type "${store.name}" to confirm`
          }
          placeholder={store.name}
          value={deleteConfirmText}
          onChange={(event) => setDeleteConfirmText(event.target.value)}
        />
      </ConfirmDialog>
    </>
  )
}
