"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import type { StoreCaptionDraftDto } from "@hangbong/contracts"
import { RiAddLine, RiDeleteBinLine, RiEditLine } from "@remixicon/react"

import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { EmptyState } from "@workspace/ui/components/base/empty-state/empty-state"
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { DashboardQueryError } from "@/components/dashboard/dashboard-skeletons"
import { PostSummary } from "@/components/dashboard/posts/post-parts"
import {
  DataTableCard,
  DataTableList,
  DataTableMessage,
  DataTableSearch,
  DataTableSkeleton,
  RowMenuButton,
} from "@/components/ui/data-table"
import { ButtonNextLink } from "@/components/ui/links"
import { useDraftActions, type useCaptionDrafts } from "@/hooks"
import { formatNotificationTime } from "@/lib/notifications"
import { searchDrafts, writePostHref } from "@/lib/posts"
import { toast } from "@/lib/toast"

export function DraftsTab({
  storeId,
  query,
  isKm,
  photoOf,
  impersonationSessionId,
}: {
  storeId: string
  query: ReturnType<typeof useCaptionDrafts>
  isKm: boolean
  photoOf: (productId: string | null) => string | null
  impersonationSessionId?: string
}) {
  const router = useRouter()
  const [search, setSearch] = React.useState("")
  const { save, remove } = useDraftActions(storeId, impersonationSessionId)
  const label = isKm ? "សេចក្តីព្រាង" : "Drafts"

  if (query.error && !query.data) {
    return (
      <DashboardQueryError
        title={isKm ? "មិនអាចផ្ទុកសេចក្តីព្រាងបានទេ" : "Could not load the drafts"}
        message={query.error.message}
        onRetry={() => void query.refresh()}
        retrying={query.refreshing}
      />
    )
  }

  const rows = searchDrafts(query.data?.drafts ?? [], search)
  const nameOf = (draft: StoreCaptionDraftDto) =>
    (isKm && draft.productNameKm) || draft.productName
  const editedAt = (draft: StoreCaptionDraftDto) =>
    formatNotificationTime(draft.updatedAt, query.updatedAt, isKm)
  const open = (draft: StoreCaptionDraftDto) =>
    router.push(writePostHref({ productId: draft.productId }))

  const restore = async (draft: StoreCaptionDraftDto) => {
    const { goal, language, tone, note, caption } = draft
    const result = await save.mutate({
      goal,
      language,
      tone,
      note,
      caption,
      product: {
        id: draft.productId,
        name: draft.productName,
        nameKm: draft.productNameKm,
      },
    })
    if (!result.ok) {
      toast.warning(isKm ? "មិនអាចយកមកវិញបានទេ" : result.message)
    }
  }
  const handleDelete = async (draft: StoreCaptionDraftDto) => {
    const result = await remove.mutate({ productId: draft.productId })
    if (!result.ok) {
      toast.warning(isKm ? "មិនអាចលុបបានទេ" : result.message)
      return
    }
    toast.success(isKm ? "បានលុបសេចក្តីព្រាង" : "Draft deleted", {
      action: {
        label: isKm ? "មិនធ្វើវិញ" : "Undo",
        onClick: () => void restore(draft),
      },
    })
  }
  const menu = (draft: StoreCaptionDraftDto) => (
    <ActionMenu
      aria-label={isKm ? "សកម្មភាព" : "Draft actions"}
      trigger={
        <RowMenuButton
          aria-label={
            isKm
              ? `សកម្មភាពសម្រាប់សេចក្តីព្រាង ${nameOf(draft)}`
              : `Actions for the ${nameOf(draft)} draft`
          }
        />
      }
    >
      <ActionMenuSection>
        <ActionMenuItem icon={RiEditLine} onAction={() => open(draft)}>
          {isKm ? "កែ" : "Edit"}
        </ActionMenuItem>
        <ActionMenuItem
          icon={RiDeleteBinLine}
          variant="danger"
          onAction={() => void handleDelete(draft)}
        >
          {isKm ? "លុបសេចក្តីព្រាង" : "Delete draft"}
        </ActionMenuItem>
      </ActionMenuSection>
    </ActionMenu>
  )

  const searchLabel = isKm ? "ស្វែងរកសេចក្តីព្រាង" : "Search drafts"
  return (
    <DataTableCard
      search={
        <DataTableSearch
          aria-label={searchLabel}
          placeholder={searchLabel}
          shape="rounded"
          value={search}
          onChange={setSearch}
        />
      }
    >
      {!query.data ? (
        <DataTableSkeleton
          label={isKm ? "កំពុងផ្ទុកសេចក្តីព្រាង" : "Loading drafts"}
          rows={3}
          columns={2}
        />
      ) : rows.length === 0 ? (
        <DataTableMessage>
          <EmptyState
            figure="no-results"
            size="section"
            title={
              search
                ? isKm
                  ? "រកមិនឃើញសេចក្តីព្រាង"
                  : "No drafts match"
                : isKm
                  ? "មិនមានសេចក្តីព្រាង"
                  : "No drafts"
            }
            description={
              search
                ? isKm
                  ? "សូមសាកពាក្យ ឬផលិតផលផ្សេង។"
                  : "Try another word or product."
                : isKm
                  ? "ការផុសដែលអ្នកចាប់ផ្តើមសរសេរ នឹងរក្សាទុកនៅទីនេះ រហូតដល់អ្នកផុស ឬកំណត់ពេល។"
                  : "A post you start is kept here until you post or schedule it."
            }
            actions={
              search ? undefined : (
                <ButtonNextLink
                  size="small"
                  leadingIcon={RiAddLine}
                  href={writePostHref()}
                >
                  {isKm ? "ការផុសថ្មី" : "New post"}
                </ButtonNextLink>
              )
            }
          />
        </DataTableMessage>
      ) : (
        <>
          <div className="hidden md:block">
            <Table aria-label={label} className="table-fixed">
              <TableHeader>
                <TableColumn isRowHeader>{isKm ? "ការផុស" : "Post"}</TableColumn>
                <TableColumn className="w-44">
                  {isKm ? "កែចុងក្រោយ" : "Last edited"}
                </TableColumn>
                <TableColumn className="w-14">
                  <span className="sr-only">
                    {isKm ? "សកម្មភាព" : "Actions"}
                  </span>
                </TableColumn>
              </TableHeader>
              <TableBody>
                {rows.map((draft) => (
                  <TableRow
                    key={draft.productId}
                    id={draft.productId}
                    textValue={nameOf(draft)}
                    className="cursor-pointer"
                    onAction={() => open(draft)}
                  >
                    <TableCell>
                      <PostSummary
                        photo={photoOf(draft.productId)}
                        title={draft.caption}
                        detail={nameOf(draft)}
                      />
                    </TableCell>
                    <TableCell className="text-text-secondary tabular-nums">
                      {editedAt(draft)}
                    </TableCell>
                    <TableCell>
                      <span className="flex justify-end">{menu(draft)}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DataTableList className="md:hidden">
            {rows.map((draft) => (
              <div
                key={draft.productId}
                className="flex items-center gap-2 px-3 py-3"
              >
                <button
                  type="button"
                  onClick={() => open(draft)}
                  className="flex min-w-0 flex-1 cursor-pointer rounded-lg text-start outline-none focus-visible:ring-2 focus-visible:ring-border-focus-ring"
                >
                  <PostSummary
                    photo={photoOf(draft.productId)}
                    title={draft.caption}
                    detail={`${nameOf(draft)} · ${editedAt(draft)}`}
                  />
                </button>
                {menu(draft)}
              </div>
            ))}
          </DataTableList>
        </>
      )}
    </DataTableCard>
  )
}
