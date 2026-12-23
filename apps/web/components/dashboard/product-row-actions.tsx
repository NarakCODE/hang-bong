"use client"

import * as React from "react"
import { buildProductDeepLink } from "@hangbong/contracts"
import {
  RiArchiveLine,
  RiBox3Line,
  RiDeleteBinLine,
  RiEyeLine,
  RiLinkM,
  RiMoreLine,
  RiPencilLine,
  RiSendPlane2Line,
} from "@remixicon/react"

import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSection,
  ActionMenuSeparator,
} from "@workspace/ui/components/base/dropdown/action-menu"
import { toast } from "@/lib/toast"
import type { ProductRecord, ProductVariant } from "@/lib/hangbong-types"
import { IconButton } from "@workspace/ui/components/base/buttons/icon-button"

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
  isTogglingPublish: boolean
  onEdit: (productId: string) => void
  onAdjustStock: (product: ProductRecord, variant: ProductVariant) => void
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
  isTogglingPublish,
  onEdit,
  onAdjustStock,
  onTogglePublish,
  onPostToChannel,
  onDelete,
}: ProductRowActionsProps) {
  const [postingChannel, setPostingChannel] = React.useState(false)
  const postingChannelRef = React.useRef(false)
  const isRowPending = postingChannel || isTogglingPublish

  const hasBotLink = Boolean(botUsername?.trim())
  const canPostChannel =
    canEditCatalog &&
    botConnected &&
    Boolean(telegramChannelId?.trim()) &&
    product.active
  const hasPrimaryGroup = canEditCatalog || canAdjustStock
  const hasSecondaryGroup = hasBotLink || canEditCatalog

  if (!hasPrimaryGroup && !hasSecondaryGroup) return null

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

  return (
    <ActionMenu
      aria-label={`Actions for ${product.name}`}
      trigger={
        <IconButton
          icon={RiMoreLine}
          isLoading={isRowPending}
          type="button"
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
          {canAdjustStock ? (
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
  )
}
