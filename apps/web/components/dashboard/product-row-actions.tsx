"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { buildProductDeepLink } from "@hangbong/contracts"
import {
  RiArchiveLine,
  RiBox3Line,
  RiDeleteBinLine,
  RiEyeLine,
  RiLinkM,
  RiPencilLine,
  RiQuillPenLine,
  RiSendPlane2Line,
} from "@remixicon/react"

import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { Button } from "@workspace/ui/components/base/buttons/button"
import {
  AdjustStockPopover,
  type AdjustStockConfirmFn,
} from "@/components/dashboard/adjust-stock-dialog"
import { toast } from "@/lib/toast"
import type { ProductRecord, ProductVariant } from "@/lib/hangbong-types"
import { RowMenuButton } from "@/components/ui/data-table"

const MENU_ICON_CLASS =
  "size-4 shrink-0 text-text-secondary group-data-[highlighted]/item:text-text-primary"

export interface ProductRowActionsProps {
  product: ProductRecord
  variant: ProductVariant
  botUsername?: string
  botConnected: boolean
  telegramChannelId?: string
  canEditCatalog: boolean
  canAdjustStock: boolean
  showAdjustStockButton?: boolean
  isTogglingPublish: boolean
  onEdit: (productId: string) => void
  onAdjustStock: (product: ProductRecord, variant: ProductVariant) => void
  onConfirmAdjustStock?: AdjustStockConfirmFn
  onTogglePublish: (product: ProductRecord) => void
  onPostToChannel: (productId: string) => Promise<boolean>
  onDelete: (product: ProductRecord) => void
}

export function ProductRowActions({
  product,
  variant,
  botUsername,
  botConnected,
  telegramChannelId,
  canEditCatalog,
  canAdjustStock,
  showAdjustStockButton = false,
  isTogglingPublish,
  onEdit,
  onAdjustStock,
  onConfirmAdjustStock,
  onTogglePublish,
  onPostToChannel,
  onDelete,
}: ProductRowActionsProps) {
  const router = useRouter()
  const [postingChannel, setPostingChannel] = React.useState(false)
  const postingChannelRef = React.useRef(false)
  const isRowPending = postingChannel || isTogglingPublish

  const hasBotLink = Boolean(botUsername?.trim())
  const canPostChannel =
    canEditCatalog &&
    botConnected &&
    Boolean(telegramChannelId?.trim()) &&
    product.active
  const showAdjustButton = canAdjustStock && showAdjustStockButton
  const showAdjustInMenu = canAdjustStock && !showAdjustStockButton
  const hasPrimaryGroup = canEditCatalog || showAdjustInMenu
  const hasSecondaryGroup = hasBotLink || canEditCatalog

  if (!showAdjustButton && !hasPrimaryGroup && !hasSecondaryGroup) return null

  const handleCopyLink = () => {
    if (!botUsername) return
    const url = buildProductDeepLink(botUsername, product.id)
    void navigator.clipboard.writeText(url).then(() => {
      toast.success("Product link copied")
    })
  }

  const handlePostChannel = () => {
    if (postingChannelRef.current) return
    postingChannelRef.current = true
    setPostingChannel(true)
    void onPostToChannel(product.id).finally(() => {
      postingChannelRef.current = false
      setPostingChannel(false)
    })
  }

  const menu =
    hasPrimaryGroup || hasSecondaryGroup ? (
      <ActionMenu
        aria-label={`Actions for ${product.name}`}
        trigger={
          <RowMenuButton
            isLoading={isRowPending}
            aria-label={`Actions for ${product.name}`}
          />
        }
      >
        {hasPrimaryGroup ? (
          <ActionMenuSection>
            {canEditCatalog ? (
              <ActionMenuItem
                icon={RiPencilLine}
                onAction={() => onEdit(product.id)}
              >
                Edit product
              </ActionMenuItem>
            ) : null}
            {showAdjustInMenu ? (
              <ActionMenuItem
                icon={RiBox3Line}
                onAction={() => onAdjustStock(product, variant)}
              >
                Adjust stock
              </ActionMenuItem>
            ) : null}
          </ActionMenuSection>
        ) : null}
        {hasPrimaryGroup && hasSecondaryGroup ? <ActionMenuSeparator /> : null}
        {hasSecondaryGroup ? (
          <ActionMenuSection>
            {hasBotLink ? (
              <ActionMenuItem icon={RiLinkM} onAction={handleCopyLink}>
                Copy Telegram link
              </ActionMenuItem>
            ) : null}
            {canEditCatalog ? (
              <ActionMenuItem
                icon={RiQuillPenLine}
                onAction={() =>
                  router.push(`/dashboard/posts/write?product=${product.id}`)
                }
              >
                Write a post
              </ActionMenuItem>
            ) : null}
            {canPostChannel ? (
              <ActionMenuItem
                icon={RiSendPlane2Line}
                onAction={handlePostChannel}
                isDisabled={postingChannel}
                textValue={
                  product.telegramChannelMessageId
                    ? "Repost to channel"
                    : "Post to channel"
                }
              >
                {product.telegramChannelMessageId
                  ? "Repost to channel"
                  : "Post to channel"}
              </ActionMenuItem>
            ) : null}
            {canEditCatalog ? (
              <ActionMenuItem
                icon={product.active ? RiArchiveLine : RiEyeLine}
                onAction={() => onTogglePublish(product)}
                isDisabled={isTogglingPublish}
                textValue={product.active ? "Move to draft" : "Publish"}
              >
                {product.active ? "Move to draft" : "Publish"}
              </ActionMenuItem>
            ) : null}
          </ActionMenuSection>
        ) : null}
        {canEditCatalog ? (
          <>
            <ActionMenuSeparator />
            <ActionMenuSection>
              <ActionMenuItem
                icon={RiDeleteBinLine}
                variant="danger"
                onAction={() => onDelete(product)}
                isDisabled={isTogglingPublish}
              >
                Delete product
              </ActionMenuItem>
            </ActionMenuSection>
          </>
        ) : null}
      </ActionMenu>
    ) : null

  if (!showAdjustButton) return menu

  return (
    <div className="inline-flex items-center justify-end gap-2">
      {onConfirmAdjustStock ? (
        <AdjustStockPopover
          product={product}
          variant={variant}
          onConfirm={onConfirmAdjustStock}
          trigger={
            <Button
              variant="secondary"
              size="small"
              type="button"
              onClick={(event) => event.stopPropagation()}
            >
              Adjust stock
            </Button>
          }
        />
      ) : (
        <Button
          variant="secondary"
          size="small"
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onAdjustStock(product, variant)
          }}
        >
          Adjust stock
        </Button>
      )}
      {menu}
    </div>
  )
}
