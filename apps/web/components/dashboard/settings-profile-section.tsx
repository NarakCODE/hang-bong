"use client"

import * as React from "react"
import { RotateCcwIcon, UploadIcon } from "lucide-react"

import { Avatar } from "@workspace/ui/components/ui/avatar"
import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Input } from "@workspace/ui/components/ui/input"
import { toast } from "@workspace/ui/components/ui/toast"
import { useAccess } from "@/components/auth/access-provider"
import {
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { useUpdateMyProfile, useUploadMyAvatar } from "@/hooks"
import { useSerializedAutoSave } from "@/hooks/use-auto-save"
import { toSafeMediaUrl } from "@/lib/media-url"
import type { SessionUser } from "@/lib/models/session"
import { uploadValidatedImages } from "@/lib/upload-image"
import { HugeiconsIcon } from "@hugeicons/react";
import { Delete02Icon } from "@hugeicons/core-free-icons";

function avatarSourceLabel(user: SessionUser): string {
  switch (user.avatarSource) {
    case "google":
      return "Using your Google profile photo."
    case "custom":
      return "Custom uploaded photo."
    case "telegram":
      return "Using your Telegram profile photo."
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
      setDisplayName((prev) =>
        prev === prevSynced ? user.displayName : prev
      )
    }
  }, [user])

  if (!user) return null

  const trimmedName = displayName.trim()
  const busy = busyAction !== null
  const previewSrc = toSafeMediaUrl(user.avatarUrl) ?? undefined
  const providers = user.linkedProviders ?? []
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

  const handleAvatarUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    await runAction("upload", async () => {
      const uploaded: { user?: SessionUser } = {}
      const urls = await uploadValidatedImages({
        files: [file],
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
        toast.success({ heading: "Profile photo updated" })
      } else if (urls[0]) {
        applyUpdatedUser?.({
          ...user,
          avatarUrl: urls[0],
          avatarSource: "custom",
        })
        toast.success({ heading: "Profile photo updated" })
      }
    })
  }

  const handleUseGooglePhoto = () => {
    void runAction("google", async () => {
      const result = await updateProfileMutation.mutate({ avatarUrl: null })
      if (!result.ok) {
        toast.error({
          heading: "Could not switch to Google photo",
          description: result.message,
        })
        return
      }
      applyUpdatedUser?.(result.data)
      toast.success({ heading: "Using Google profile photo" })
    })
  }

  const handleRemoveAvatar = () => {
    void runAction("remove", async () => {
      const result = await updateProfileMutation.mutate({ avatarUrl: "" })
      if (!result.ok) {
        toast.error({
          heading: "Could not remove profile photo",
          description: result.message,
        })
        return
      }
      applyUpdatedUser?.(result.data)
      toast.success({ heading: "Profile photo removed" })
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
      toast.error({
        heading: "Could not save profile",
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
    <div className="flex flex-col">
      <SettingsGroup>
        <input
          ref={fileInputRef}
          type="file"
          aria-label="Upload profile photo"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          className="hidden"
          onChange={(event) => void handleAvatarUpload(event)}
        />
        <div className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            <Avatar
              src={previewSrc}
              fallbackText={trimmedName || user.email || "User"}
              imageAlt={trimmedName || "User profile photo"}
              size={56}
              textSize="large"
              className="rounded-full"
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-body-small-medium text-text-primary">
                {trimmedName || user.displayName}
              </span>
              <span className="text-body-mini-regular text-text-secondary">
                {avatarSourceLabel(user)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              mode="secondary"
              size="small"
              iconStart={<UploadIcon aria-hidden="true" />}
              loading={{ isLoading: busyAction === "upload" }}
              disabled={busy || readOnly}
              onClick={() => fileInputRef.current?.click()}
            >
              {user.avatarUrl ? "Upload new" : "Upload photo"}
            </Button>
            {canRestoreGoogle ? (
              <Button
                type="button"
                mode="ghost"
                size="small"
                iconStart={<RotateCcwIcon aria-hidden="true" />}
                loading={{ isLoading: busyAction === "google" }}
                disabled={busy || readOnly}
                onClick={handleUseGooglePhoto}
              >
                Use Google photo
              </Button>
            ) : null}
            {user.avatarUrl ? (
              <Button
                type="button"
                mode="ghost"
                size="small"
                iconStart={<HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />}
                loading={{ isLoading: busyAction === "remove" }}
                disabled={busy || readOnly}
                onClick={handleRemoveAvatar}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </div>
      </SettingsGroup>

      <SettingsGroup
        title="Account"
        footer={
          readOnly
            ? "Profile changes are disabled while viewing as support."
            : "Changes to your name and photo apply immediately across workspaces."
        }
      >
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
              onChange={(event) => {
                const next = event.target.value
                setDisplayName(next)
                if (nameError && next.trim().length > 0) {
                  setNameError(null)
                }
                autoSave.schedule(() => commitDisplayName(next, false))
              }}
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
              required
              disabled={busy || readOnly}
              error={Boolean(nameError)}
              errorMessage={nameError ?? undefined}
              className="w-full sm:w-72"
            />
          }
        />
        <SettingsRow
          title="Email address"
          description="Primary account email for sign-in and alerts."
          action={
            <span className="truncate text-body-small-regular text-text-secondary">
              {user.email ?? "Not set"}
            </span>
          }
        />
        <SettingsRow
          title="Sign-in methods"
          description="Connected authentication providers on this account."
          action={
            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
              {providers.includes("google") ? (
                <Badge title="Google" type="blue" size="small" />
              ) : null}
              {providers.includes("telegram") ? (
                <Badge title="Telegram" type="cyan" size="small" />
              ) : null}
              {user.hasPassword ? (
                <Badge title="Password" type="gray" size="small" />
              ) : null}
              {!providers.length && !user.hasPassword ? (
                <Badge title="Session" type="gray" size="small" />
              ) : null}
            </div>
          }
        />
        <SettingsRow
          title="Two-factor authentication"
          description="Extra verification step at sign-in."
          action={
            <Badge
              title={user.mfaEnabled ? "Enabled" : "Not enabled"}
              type={user.mfaEnabled ? "green" : "gray"}
              size="small"
            />
          }
        />
      </SettingsGroup>
    </div>
  )
}
