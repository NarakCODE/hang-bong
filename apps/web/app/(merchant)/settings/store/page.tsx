"use client"

import * as React from "react"
import type { BusinessType } from "@hangbong/contracts"

import { toast } from "@workspace/ui/components/ui/toast"
import { useAccess } from "@/components/auth/access-provider"
import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { StoreDetailsSections } from "@/components/dashboard/store-details-sections"
import {
  parseStoreSlug,
  useSettingsWorkspace,
} from "@/components/dashboard/settings-workspace-provider"
import { useUpdateStoreBasics, useUploadProductImage } from "@/hooks"
import { hasStorePermission } from "@/lib/hangbong-types"
import type { StoreMembership } from "@/lib/models/workspace"
import { useAppQueryClient } from "@/lib/query/hooks"
import { queryKeys } from "@/lib/query/keys"
import { createMerchantScope } from "@/lib/query/scope"
import { storeRecordToMembership } from "@/lib/stores-management"
import { uploadValidatedImages } from "@/lib/upload-image"

export default function SettingsStorePage() {
  const queryClient = useAppQueryClient()
  const access = useAccess()
  const {
    activeStore,
    locale,
    impersonation,
    canManageStore,
    canManageSettings,
    storeUnavailable,
    name,
    setName,
    nameError,
    setNameError,
    slug,
    setSlug,
    slugError,
    setSlugError,
    location,
    locationDetail,
    setLocationDetail,
    locationError,
    storeCurrency,
    setStoreCurrency,
    supportHandle,
    setSupportHandle,
    supportHandleError,
    setSupportHandleError,
    scheduleStoreSave,
    flushStoreSave,
    handleFieldKeyDown,
    openDeleteStoreModal,
  } = useSettingsWorkspace()

  const { role, updateStorefrontUi, isActionPending } = useHangBong()
  const uploadCoverMutation = useUploadProductImage(activeStore.id)
  const updateStoreBasicsMutation = useUpdateStoreBasics()
  const [businessTypeOverride, setBusinessTypeOverride] =
    React.useState<BusinessType | null>(null)

  if (storeUnavailable || !canManageStore) return null

  const principalId = access?.user.id ?? ""
  const canEdit = canManageStore && !impersonation
  const canEditCover =
    !impersonation &&
    hasStorePermission(role, "builder:edit") &&
    hasStorePermission(role, "catalog:edit")
  const savingCover = isActionPending("store:ui-config")
  const businessType =
    businessTypeOverride ?? activeStore.businessType ?? "general_retail"

  const handleBusinessTypeChange = async (next: BusinessType) => {
    if (!canEdit || next === businessType) return
    const previous = businessTypeOverride
    setBusinessTypeOverride(next)
    const res = await updateStoreBasicsMutation.mutate({
      storeId: activeStore.id,
      patch: { businessType: next },
    })
    if (!res.ok) {
      setBusinessTypeOverride(previous)
      toast.error({
        heading:
          locale === "km"
            ? "មិនអាចរក្សាទុកប្រភេទអាជីវកម្មបានទេ"
            : "Could not update business type",
        description: res.message,
      })
      return
    }
    const updated = storeRecordToMembership(res.data, role)
    access?.upsertStore(updated)
    setBusinessTypeOverride(null)
    if (principalId) {
      queryClient.setQueryData<StoreMembership[]>(
        queryKeys.myStores(principalId),
        (prev) =>
          prev
            ? prev.map((item) => (item.id === updated.id ? updated : item))
            : prev
      )
      void queryClient.invalidateQueries({
        queryKey: queryKeys.store(
          createMerchantScope({
            principalId,
            storeId: updated.id,
          })
        ),
      })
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
    return updateStorefrontUi({ coverImageUrl: url })
  }

  const handleRemoveCover = async (): Promise<boolean> => {
    return updateStorefrontUi({ coverImageUrl: null })
  }

  return (
    <StoreDetailsSections
      key={activeStore.id}
      idPrefix="settings-store"
      locale={locale}
      storeNameFallback={activeStore.name}
      coverImageUrl={activeStore.uiConfig.coverImageUrl}
      logoUrl={activeStore.logoUrl}
      canEdit={canEdit}
      canEditCover={canEditCover}
      savingCover={savingCover}
      canDelete={canManageSettings && !impersonation}
      name={name}
      nameError={nameError}
      slug={slug}
      slugError={slugError}
      businessType={businessType}
      businessTypeBusy={updateStoreBasicsMutation.pending}
      location={location}
      locationDetail={locationDetail}
      locationError={locationError}
      currency={storeCurrency}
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
        scheduleStoreSave({ name: nextName })
      }}
      onSlugChange={(nextSlug) => {
        if (slugError && parseStoreSlug(nextSlug)) {
          setSlugError(null)
        }
        setSlug(nextSlug)
        scheduleStoreSave({ slug: nextSlug })
      }}
      onBusinessTypeChange={(next) => void handleBusinessTypeChange(next)}
      onLocationDetailChange={(next) => {
        setLocationDetail(next)
      }}
      onLocationDetailCommit={(next) => {
        if (next) {
          flushStoreSave({ locationDetail: next }, false)
        }
      }}
      onSupportHandleChange={(nextHandle) => {
        if (
          supportHandleError &&
          nextHandle.trim().replace(/^@/, "").length <= 64
        ) {
          setSupportHandleError(null)
        }
        setSupportHandle(nextHandle)
        scheduleStoreSave({ supportHandle: nextHandle })
      }}
      onCurrencyChange={(nextCurrency) => {
        setStoreCurrency(nextCurrency)
        flushStoreSave({ currency: nextCurrency }, false)
      }}
      onFieldBlur={() => flushStoreSave()}
      onFieldKeyDown={handleFieldKeyDown}
      onUploadCoverFile={handleUploadCoverFile}
      onRemoveCover={handleRemoveCover}
      onDeleteStore={openDeleteStoreModal}
    />
  )
}
