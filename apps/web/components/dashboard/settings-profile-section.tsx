"use client"

import * as React from "react"
import {
  RiAnticlockwiseLine,
  RiDeleteBinLine,
  RiUpload2Line,
} from "@remixicon/react"

import { Button } from "@workspace/ui/components/base/buttons/button"
import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Input } from "@workspace/ui/components/base/input/input"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { toast } from "@/lib/toast"
import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import { LightboxImage } from "@/components/ui/image-lightbox"
import { useAccess } from "@/components/auth/access-provider"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { SettingsMfaDialog } from "@/components/dashboard/settings-mfa-dialog"
import { SettingsPasswordDialog } from "@/components/dashboard/settings-password-dialog"
import { useUpdateMyProfile, useUploadMyAvatar } from "@/hooks"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { SessionUser } from "@/lib/models/session"
import { inferImageMimeType, uploadValidatedImages } from "@/lib/upload-image"
import { PersonAvatar } from "@/components/ui/person-avatar"

function avatarSourceLabel(user: SessionUser): string {
  switch (user.avatarSource) {
    case "google":
      return "Using your Google profile photo."
    case "custom":
      return "Custom uploaded photo."
    case "telegram":
      return "Using your Telegram profile photo."
    case "facebook":
      return "Using your Facebook profile photo."
    default:
      return "No profile photo set. Showing initials."
  }
}

export function SettingsProfileSection({
  user: userProp,
  onUserUpdated,
  readOnly = false,
}: {
  user?: SessionUser
  onUserUpdated?: (user: SessionUser) => void
  readOnly?: boolean
}) {
  const access = useAccess()
  const user = userProp ?? access?.user
  const applyUpdatedUser = onUserUpdated ?? access?.updateUser

  const updateProfileMutation = useUpdateMyProfile()
  const uploadAvatarMutation = useUploadMyAvatar()

  const [displayName, setDisplayName] = React.useState(user?.displayName ?? "")
  const [nameError, setNameError] = React.useState<string | null>(null)
  const [busyAction, setBusyAction] = React.useState<
    "upload" | "google" | "remove" | null
  >(null)
  const [cropFile, setCropFile] = React.useState<File | null>(null)
  const [failedPhotoSrc, setFailedPhotoSrc] = React.useState<string | null>(
    null
  )
  const [mfaSetupOpen, setMfaSetupOpen] = React.useState(false)
  const [passwordOpen, setPasswordOpen] = React.useState(false)
  const [mfaLockMessage, setMfaLockMessage] = React.useState("")
  const busyRef = React.useRef(false)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const lastSyncedNameRef = React.useRef(user?.displayName ?? "")
  const lastAttemptedNameRef = React.useRef(user?.displayName.trim() ?? "")
  const autoSave = useSerializedAutoSave(550)

  React.useEffect(() => {
    if (!user) return
    if (lastSyncedNameRef.current !== user.displayName) {
      const prevSynced = lastSyncedNameRef.current
      lastSyncedNameRef.current = user.displayName
      lastAttemptedNameRef.current = user.displayName.trim()
      setDisplayName((prev) => (prev === prevSynced ? user.displayName : prev))
    }
  }, [user])

  const previewSrc = toSafeMediaUrl(user?.avatarUrl) ?? undefined
  const photoFailed = Boolean(previewSrc) && failedPhotoSrc === previewSrc

  if (!user) return null

  const hasPassword = user.hasPassword !== false
  const trimmedName = displayName.trim()
  const busy = busyAction !== null
  const imageAlt = trimmedName || "User profile photo"
  const canRestoreGoogle =
    Boolean(user.googleAvatarUrl) && user.avatarSource !== "google"

  const runAction = async (
    action: NonNullable<typeof busyAction>,
    fn: () => Promise<void>
  ) => {
    if (readOnly || busyRef.current) return
    busyRef.current = true
    setBusyAction(action)
    try {
      await fn()
    } finally {
      busyRef.current = false
      setBusyAction(null)
    }
  }

  const uploadCroppedAvatar = async (croppedFile: File) => {
    await runAction("upload", async () => {
      const uploaded: { user?: SessionUser } = {}
      const urls = await uploadValidatedImages({
        files: [croppedFile],
        maxRemaining: 1,
        maxReachedMessage: "Select one image",
        upload: async (payload) => {
          const result = await uploadAvatarMutation.mutate(payload)
          if (result.ok) {
            uploaded.user = result.data.user
          }
          return result
        },
      })
      if (uploaded.user) {
        applyUpdatedUser?.(uploaded.user)
        toast.success("Profile photo updated")
      } else if (urls[0]) {
        applyUpdatedUser?.({
          ...user,
          avatarUrl: urls[0],
          avatarSource: "custom",
        })
        toast.success("Profile photo updated")
      }
    })
  }

  const handleAvatarUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file || readOnly || busyRef.current) return
    if (!inferImageMimeType(file)) {
      toast.warning(`Skipped ${file.name} (use JPG, PNG, WebP, GIF, or AVIF)`)
      return
    }
    setCropFile(file)
  }

  const handleUseGooglePhoto = () => {
    void runAction("google", async () => {
      const result = await updateProfileMutation.mutate({ avatarUrl: null })
      if (!result.ok) {
        toast.error("Could not switch to Google photo", {
          description: result.message,
        })
        return
      }
      applyUpdatedUser?.(result.data)
      toast.success("Using Google profile photo")
    })
  }

  const handleRemoveAvatar = () => {
    void runAction("remove", async () => {
      const result = await updateProfileMutation.mutate({ avatarUrl: "" })
      if (!result.ok) {
        toast.error("Could not remove profile photo", {
          description: result.message,
        })
        return
      }
      applyUpdatedUser?.(result.data)
      toast.success("Profile photo removed")
    })
  }

  const commitDisplayName = async (rawName: string, showEmptyError = false) => {
    if (readOnly) return
    const nextName = rawName.trim()
    if (!nextName) {
      if (showEmptyError) {
        setNameError("Display name is required.")
      }
      return
    }
    setNameError(null)
    if (nextName === lastAttemptedNameRef.current) return
    const prevAttempted = lastAttemptedNameRef.current
    lastAttemptedNameRef.current = nextName
    const result = await updateProfileMutation.mutate({
      displayName: nextName,
    })
    if (!result.ok) {
      lastAttemptedNameRef.current = prevAttempted
      toast.error("Could not save profile", {
        description: result.message,
      })
      return
    }
    lastSyncedNameRef.current = result.data.displayName
    lastAttemptedNameRef.current = result.data.displayName.trim()
    setDisplayName((prev) =>
      prev.trim() === nextName ? result.data.displayName : prev
    )
    applyUpdatedUser?.(result.data)
  }

  return (
    <SettingsGroup
      footer={
        readOnly
          ? "Profile changes are disabled while viewing as support."
          : "Changes to your name and photo apply immediately across workspaces."
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        aria-label="Upload profile photo"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(event) => void handleAvatarUpload(event)}
      />
      <div className="flex flex-col gap-4 py-3 pe-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="flex min-w-0 items-center gap-3.5">
          {previewSrc && !photoFailed ? (
            <LightboxImage
              src={previewSrc}
              alt={imageAlt}
              caption={trimmedName || user.displayName}
              width={48}
              height={48}
              buttonClassName="size-12 shrink-0 rounded-full after:pointer-events-none after:absolute after:inset-0 after:z-10 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-border-button-default"
              className="size-full object-cover"
              onError={() => setFailedPhotoSrc(previewSrc)}
            />
          ) : (
            <PersonAvatar
              name={trimmedName || user.email || "User"}
              size="lg"
              className="size-12"
            />
          )}
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-body-medium text-text-primary">
              {trimmedName || user.displayName}
            </span>
            <span className="text-body-2-regular text-text-secondary">
              {avatarSourceLabel(user)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end">
          <LoadingButton
            variant="secondary"
            size="small"
            leadingIcon={RiUpload2Line}
            isLoading={busyAction === "upload"}
            type="button"
            disabled={busy || readOnly}
            onClick={() => fileInputRef.current?.click()}
          >
            {user.avatarUrl ? "Upload new" : "Upload photo"}
          </LoadingButton>
          {canRestoreGoogle ? (
            <LoadingButton
              variant="secondary"
              size="small"
              leadingIcon={RiAnticlockwiseLine}
              isLoading={busyAction === "google"}
              type="button"
              disabled={busy || readOnly}
              onClick={handleUseGooglePhoto}
            >
              Use Google photo
            </LoadingButton>
          ) : null}
          {user.avatarUrl ? (
            <LoadingButton
              variant="danger"
              size="small"
              leadingIcon={RiDeleteBinLine}
              isLoading={busyAction === "remove"}
              type="button"
              disabled={busy || readOnly}
              onClick={handleRemoveAvatar}
            >
              Remove
            </LoadingButton>
          ) : null}
        </div>
      </div>
      <SettingsRow
        title="Display name"
        htmlFor="profile-display-name"
        description="Shown in the workspace sidebar and team member list."
        action={
          <Input
            id="profile-display-name"
            aria-label="Display name"
            placeholder="Your name"
            value={displayName}
            onBlur={() =>
              autoSave.flush(() => commitDisplayName(displayName, true))
            }
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault()
                autoSave.flush(() => commitDisplayName(displayName, true))
              }
            }}
            maxLength={80}
            isRequired
            isDisabled={busy || readOnly}
            errorMessage={nameError ?? undefined}
            className={SETTINGS_CONTROL_CLASS}
            onChange={(value) => {
              const next = value
              setDisplayName(next)
              if (nameError && next.trim().length > 0) {
                setNameError(null)
              }
              autoSave.schedule(() => commitDisplayName(next, false))
            }}
            isInvalid={Boolean(nameError)}
            validationBehavior="aria"
          />
        }
      />
      <SettingsRow
        title="Email address"
        description="Primary account email for sign-in and alerts."
        action={
          <span className="truncate text-body-regular text-text-secondary">
            {user.email ?? "Not set"}
          </span>
        }
      />
      <SettingsRow
        title="Password"
        description={
          hasPassword
            ? "Changing it signs you out on your other devices."
            : user.email
              ? "Create one to also sign in with your email."
              : "Add an email address before creating a password."
        }
        action={
          <Button
            variant="secondary"
            size="small"
            type="button"
            disabled={readOnly || (!hasPassword && !user.email)}
            onClick={() => setPasswordOpen(true)}
          >
            {hasPassword ? "Reset password" : "Create password"}
          </Button>
        }
      />
      <SettingsRow
        title="Two-factor authentication"
        htmlFor="profile-mfa"
        description={
          <>
            <span id="profile-mfa-description">
              {user.mfaEnabled
                ? "On for this account. It stays on once enabled."
                : "Extra verification step at sign-in."}
            </span>
            <span id="profile-mfa-status" role="status" className="block">
              {mfaLockMessage}
            </span>
          </>
        }
        action={
          <Switch
            id="profile-mfa"
            aria-describedby="profile-mfa-description profile-mfa-status"
            isSelected={user.mfaEnabled}
            onChange={(checked) => {
              if (readOnly) return
              if (checked) {
                if (user.mfaEnabled) return
                setMfaLockMessage("")
                setMfaSetupOpen(true)
                return
              }
              if (user.mfaEnabled) {
                setMfaLockMessage(
                  "Two-factor authentication cannot be turned off from settings."
                )
              }
            }}
            isDisabled={readOnly}
          />
        }
      />
      <SettingsPasswordDialog
        open={passwordOpen}
        hasPassword={hasPassword}
        onOpenChange={setPasswordOpen}
        onSaved={() => applyUpdatedUser?.({ ...user, hasPassword: true })}
      />
      <SettingsMfaDialog
        open={mfaSetupOpen}
        hasPassword={hasPassword}
        onOpenChange={setMfaSetupOpen}
        onEnabled={() => {
          applyUpdatedUser?.({
            ...user,
            mfaEnabled: true,
            amr: user.amr.includes("otp") ? user.amr : [...user.amr, "otp"],
          })
        }}
      />
      <ImageCropperDialog
        open={Boolean(cropFile)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setCropFile(null)
        }}
        file={cropFile}
        title="Crop profile photo"
        shape="circle"
        maxOutputDimension={1024}
        confirmLabel="Save photo"
        onConfirm={uploadCroppedAvatar}
      />
    </SettingsGroup>
  )
}
