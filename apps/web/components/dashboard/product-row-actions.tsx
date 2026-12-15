"use client"

import * as React from "react"
import { buildProductDeepLink } from "@hangbong/contracts"
import { EllipsisIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/ui/dropdown-menu"
import { toast } from "@workspace/ui/components/ui/toast"
import type { ProductRecord, ProductVariant } from "@/lib/hangbong-types"
import { HugeiconsIcon } from "@hugeicons/react"
import { Package01Icon, SentIcon } from "@hugeicons/core-free-icons"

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
      toast.success({ heading: "Product link copied" })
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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          mode="ghost"
          size="icon-sm"
          loading={{ isLoading: isRowPending }}
          aria-label={`Actions for ${product.name}`}
          className="text-text-secondary transition-[background-color,color] duration-150 ease-out hover:text-text-primary data-[state=open]:bg-control-selected data-[state=open]:text-text-primary motion-reduce:transition-none"
        >
          <EllipsisIcon aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={6}
        size={208}
        className="border border-border-gray"
      >
        {hasPrimaryGroup ? (
          <DropdownMenuGroup>
            {canEditCatalog ? (
              <DropdownMenuItem
                start="edit"
                onSelect={() => onEdit(product.id)}
              >
                Edit product
              </DropdownMenuItem>
            ) : null}
            {canAdjustStock ? (
              <DropdownMenuItem
                start={
                  <HugeiconsIcon
                    icon={Package01Icon}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={MENU_ICON_CLASS}
                  />
                }
                onSelect={() => onAdjustStock(product, variant)}
              >
                Adjust stock
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}

        {hasPrimaryGroup && hasSecondaryGroup ? (
          <DropdownMenuSeparator />
        ) : null}

        {hasSecondaryGroup ? (
          <DropdownMenuGroup>
            {hasBotLink ? (
              <DropdownMenuItem start="link" onSelect={handleCopyLink}>
                Copy Telegram link
              </DropdownMenuItem>
            ) : null}
            {canPostChannel ? (
              <DropdownMenuItem
                start={
                  <HugeiconsIcon
                    icon={SentIcon}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={MENU_ICON_CLASS}
                  />
                }
                disabled={postingChannel}
                onSelect={handlePostChannel}
              >
                {product.telegramChannelMessageId
                  ? "Repost to channel"
                  : "Post to channel"}
              </DropdownMenuItem>
            ) : null}
            {canEditCatalog ? (
              <DropdownMenuItem
                start={product.active ? "archive" : "eye"}
                disabled={isTogglingPublish}
                onSelect={() => onTogglePublish(product)}
              >
                {product.active ? "Move to draft" : "Publish"}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}

        {canEditCatalog ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                start="trash"
                variant="destructive"
                disabled={isTogglingPublish}
                onSelect={() => onDelete(product)}
              >
                Delete product
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
