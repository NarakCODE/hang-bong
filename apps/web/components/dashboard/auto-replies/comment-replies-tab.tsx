"use client"

import type * as React from "react"
import type { LiveCommentCaptureConfig } from "@hangbong/contracts"

import { LoadingButton } from "@workspace/ui/components/base/buttons/loading-button"
import { Switch } from "@workspace/ui/components/base/switch/switch"
import { Textarea } from "@workspace/ui/components/base/textarea/textarea"
import {
  SETTINGS_CONTROL_CLASS,
  SettingsGroup,
  SettingsRow,
} from "@/components/dashboard/settings-group"
import { TextNextLink } from "@/components/ui/links"
import { useUpdateGrowthSettings } from "@/hooks"
import { useSyncedDraft } from "@/hooks/use-synced-draft"
import { buildCommentsPatch } from "@/lib/auto-replies"
import { toast } from "@/lib/toast"

type SwitchKey =
  | "enabled"
  | "autoHidePhoneComments"
  | "autoReplyOnComment"
  | "sendPrivateDm"
  | "replyToKeywordComments"
  | "replyToAllComments"
  | "surfaceUnmatchedComments"
type TextKey = "publicReplyTemplate" | "replyTemplate" | "defaultReplyTemplate"

export function CommentRepliesTab({
  storeId,
  saved,
  canEdit,
  isKm,
}: {
  storeId: string
  saved: LiveCommentCaptureConfig
  canEdit: boolean
  isKm: boolean
}) {
  const updateGrowth = useUpdateGrowthSettings(storeId)
  const { draft, setDraft, isDirty } = useSyncedDraft(saved)

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canEdit || updateGrowth.pending) return
    const res = await updateGrowth.mutate(buildCommentsPatch(draft))
    if (!res.ok) {
      toast.warning(res.message)
      return
    }
    setDraft(res.data.liveCommentCapture)
    toast.success(isKm ? "បានរក្សាទុកការឆ្លើយតបមតិ" : "Comment replies saved")
  }

  const switchRow = (key: SwitchKey, title: string, description: string) => (
    <SettingsRow
      title={title}
      description={description}
      action={
        <Switch
          aria-label={title}
          isSelected={draft[key]}
          onChange={(value) =>
            setDraft((current) => ({ ...current, [key]: value }))
          }
          isDisabled={!canEdit}
        />
      }
    />
  )

  const textRow = (
    key: TextKey,
    title: string,
    description: string,
    placeholder: string
  ) => (
    <SettingsRow
      title={title}
      htmlFor={`auto-reply-${key}`}
      description={description}
      align="start"
      action={
        <Textarea
          id={`auto-reply-${key}`}
          aria-label={title}
          placeholder={placeholder}
          rows={2}
          maxLength={1000}
          value={draft[key]}
          isDisabled={!canEdit}
          className={SETTINGS_CONTROL_CLASS}
          fieldClassName="[&_textarea]:leading-relaxed"
          onChange={(value) =>
            setDraft((current) => ({ ...current, [key]: value }))
          }
        />
      }
    />
  )

  return (
    <form onSubmit={(event) => void handleSave(event)}>
      <SettingsGroup
        title={
          isKm
            ? "មតិលើ Facebook និង Instagram"
            : "Facebook and Instagram comments"
        }
        description={
          isKm
            ? "លេខកូដបញ្ជាទិញត្រូវបានឆ្លើយមុនគេ បន្ទាប់មកពាក្យគន្លឹះ ហើយចុងក្រោយគឺចម្លើយបម្រុង។"
            : "Order codes are answered first, then keywords, then the fallback reply."
        }
        action={
          canEdit ? (
            <LoadingButton
              size="small"
              isLoading={updateGrowth.pending}
              type="submit"
              disabled={!isDirty}
            >
              {isKm ? "រក្សាទុក" : "Save"}
            </LoadingButton>
          ) : null
        }
      >
        {switchRow(
          "enabled",
          isKm ? "ឆ្លើយតបមតិស្វ័យប្រវត្តិ" : "Auto-reply to comments",
          isKm
            ? "ឆ្លើយមតិលើការបង្ហោះ និងវីដេអូផ្សាយផ្ទាល់របស់អ្នក។"
            : "Answers comments on your posts and live videos."
        )}
        {draft.enabled ? (
          <>
            {switchRow(
              "autoHidePhoneComments",
              isKm
                ? "លាក់មតិដែលមានលេខទូរសព្ទ"
                : "Hide comments that include a phone number",
              isKm
                ? "លាក់មតិទាំងនោះពីការបង្ហោះ ឬវីដេអូផ្សាយផ្ទាល់។"
                : "Removes those comments from the post or live video."
            )}
            {switchRow(
              "autoReplyOnComment",
              isKm ? "ឆ្លើយជាសាធារណៈក្រោមមតិ" : "Reply publicly under the comment",
              isKm
                ? "បង្ហោះចម្លើយដែលអ្នករាល់គ្នាមើលឃើញ។"
                : "Posts a visible reply beneath matching comments."
            )}
            {draft.autoReplyOnComment
              ? textRow(
                  "publicReplyTemplate",
                  isKm ? "ចម្លើយសាធារណៈចំពោះការបញ្ជាទិញ" : "Order public reply",
                  isKm
                    ? "ប្រើ {{itemsSummary}} ដើម្បីបញ្ចូលទំនិញដែលត្រូវគ្នា។"
                    : "Use {{itemsSummary}} to insert matched items.",
                  "Thanks! We sent your checkout link in Messenger."
                )
              : null}
            {switchRow(
              "sendPrivateDm",
              isKm
                ? "ផ្ញើតំណទូទាត់តាមសារឯកជន"
                : "Send a checkout link in a private message",
              isKm
                ? "អ្នកទិញទទួលបានសារផ្ទាល់ដែលមានតំណទូទាត់។"
                : "The buyer gets a direct message with the payment link."
            )}
            {draft.sendPrivateDm
              ? textRow(
                  "replyTemplate",
                  isKm ? "សារឯកជន" : "Private message",
                  isKm
                    ? "ប្រើ {{itemsSummary}}។ តំណទូទាត់ត្រូវបានបន្ថែមក្រោយសារនេះ។"
                    : "Use {{itemsSummary}}. The checkout link is added after this message.",
                  "Got your order {{itemsSummary}}."
                )
              : null}
            {switchRow(
              "replyToKeywordComments",
              isKm ? "ប្រើច្បាប់ពាក្យគន្លឹះលើមតិ" : "Use keyword rules on comments",
              isKm
                ? "ឆ្លើយតាមច្បាប់ដែលត្រូវគ្នាពីផ្ទាំងពាក្យគន្លឹះ។"
                : "Replies with matching rules from the Keywords tab."
            )}
            {switchRow(
              "replyToAllComments",
              isKm ? "ឆ្លើយមតិផ្សេងទៀតទាំងអស់" : "Reply to all other comments",
              isKm
                ? "ផ្ញើចម្លើយបម្រុង ពេលមតិមិនត្រូវនឹងលេខកូដបញ្ជាទិញ ឬពាក្យគន្លឹះ។"
                : "Sends a fallback reply on top-level comments that do not match an order code or keyword."
            )}
            <SettingsRow
              title={
                isKm
                  ? "បង្ហាញមតិចង់ទិញដែលមិនទាន់ផ្គូផ្គង"
                  : "Surface unmatched buying comments"
              }
              description={
                <>
                  {isKm
                    ? "បង្ហាញមតិដែលមិនមានលេខកូដទំនិញ ឬពាក្យគន្លឹះនៅក្នុង "
                    : "Queue comments without a matched code or keyword inside "}
                  <TextNextLink href="/dashboard/live">
                    {isKm ? "ផ្ទាំងលក់ផ្ទាល់ និងមតិ" : "Live & Comment queue"}
                  </TextNextLink>
                  .
                </>
              }
              action={
                <Switch
                  aria-label={
                    isKm
                      ? "បង្ហាញមតិចង់ទិញដែលមិនទាន់ផ្គូផ្គង"
                      : "Surface unmatched buying comments"
                  }
                  isSelected={draft.surfaceUnmatchedComments}
                  onChange={(value) =>
                    setDraft((current) => ({
                      ...current,
                      surfaceUnmatchedComments: value,
                    }))
                  }
                  isDisabled={!canEdit}
                />
              }
            />
            {draft.replyToAllComments
              ? textRow(
                  "defaultReplyTemplate",
                  isKm ? "ចម្លើយបម្រុង" : "Fallback reply",
                  isKm
                    ? "ផ្ញើពេលគ្មានលេខកូដបញ្ជាទិញ ឬពាក្យគន្លឹះត្រូវគ្នា។"
                    : "Sent when no order code or keyword rule matches.",
                  "Thanks for commenting! Please check your inbox for details."
                )
              : null}
          </>
        ) : null}
      </SettingsGroup>
    </form>
  )
}
