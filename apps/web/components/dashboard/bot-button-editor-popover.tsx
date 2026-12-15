"use client"

import * as React from "react"
import type { BotMenuAction, BotMenuItem, BotMenuSpan } from "@hangbong/contracts"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  ArrowDownIcon,
  ArrowUpIcon,
  Delete02Icon,
  Globe02Icon,
  Invoice01Icon,
  Key01Icon,
  LinkSquare02Icon,
  Message02Icon,
  MessageMultiple01Icon,
  PackageIcon,
  RotateLeft01Icon,
  ShoppingBag02Icon,
  Store01Icon,
  UserIcon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons"

import { Button } from "@workspace/ui/components/ui/button"
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@workspace/ui/components/ui/drawer"
import { Dropdown } from "@workspace/ui/components/ui/dropdown-menu"
import { Input } from "@workspace/ui/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/ui/popover"
import { SegmentedToggleGroup } from "@workspace/ui/components/ui/segmented-tabs"
import { Textarea } from "@workspace/ui/components/ui/textarea"
import { cn } from "@/lib/utils"

import {
  BOT_MENU_ACTION_GROUPS,
  BOT_MENU_ACTION_META,
  containsKhmer,
  getEffectiveSpan,
  getMenuItemIssues,
  isMenuItemValid,
} from "./bot-menu-editor-helpers"

const ACTION_ICON_MAP: Record<BotMenuAction, typeof ShoppingBag02Icon> = {
  catalog: ShoppingBag02Icon,
  miniapp: Store01Icon,
  orders: PackageIcon,
  support: Message02Icon,
  reply: MessageMultiple01Icon,
  url: LinkSquare02Icon,
  profile: UserIcon,
  language: Globe02Icon,
  wallet: Wallet01Icon,
  transactions: Invoice01Icon,
  keys: Key01Icon,
}

export function BotActionIcon({
  action,
  className,
}: {
  action: BotMenuAction
  className?: string
}) {
  return (
    <HugeiconsIcon
      icon={ACTION_ICON_MAP[action]}
      strokeWidth={2}
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
    />
  )
}

export function BotActionSelect({
  value,
  onValueChange,
  isKm,
  withPortal = true,
  ariaLabel,
  className,
  showDescription = true,
}: {
  value: BotMenuAction
  onValueChange: (nextAction: BotMenuAction) => void
  isKm?: boolean
  withPortal?: boolean
  ariaLabel: string
  className?: string
  showDescription?: boolean
}) {
  const activeMeta = BOT_MENU_ACTION_META[value]

  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        fullSizeAndButtonWithChevronToTheRight
        mode="field"
        iconStart={<BotActionIcon action={value} className="text-text-secondary" />}
        aria-label={ariaLabel}
        className={cn("w-full", className)}
      >
        {isKm ? activeMeta.labelKm : activeMeta.label}
      </Dropdown.Trigger>
      <Dropdown.Content
        align="start"
        sideOffset={6}
        withPortal={withPortal}
        size={268}
        className={cn(withPortal ? "max-h-72" : "max-h-72 w-72")}
      >
        <Dropdown.RadioGroup
          value={value}
          onValueChange={(next) => onValueChange(next as BotMenuAction)}
        >
          {BOT_MENU_ACTION_GROUPS.map((group, groupIndex) => (
            <React.Fragment key={group.id}>
              {groupIndex > 0 ? <Dropdown.Separator /> : null}
              <Dropdown.Group>
                <Dropdown.Label size="small">
                  {isKm ? group.labelKm : group.label}
                </Dropdown.Label>
                {group.actions.map((action) => {
                  const meta = BOT_MENU_ACTION_META[action]

                  return (
                    <Dropdown.RadioItem
                      key={action}
                      value={action}
                      start={<BotActionIcon action={action} />}
                      disableTooltip
                      childrenClassName="min-w-0"
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-body-small-regular text-text-primary">
                          {isKm ? meta.labelKm : meta.label}
                        </span>
                        {showDescription ? (
                          <span className="truncate text-body-mini-regular text-text-tertiary">
                            {isKm ? meta.descriptionKm : meta.description}
                          </span>
                        ) : null}
                      </span>
                    </Dropdown.RadioItem>
                  )
                })}
              </Dropdown.Group>
            </React.Fragment>
          ))}
        </Dropdown.RadioGroup>
      </Dropdown.Content>
    </Dropdown.Root>
  )
}

export interface BotButtonEditorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: BotMenuItem
  index: number
  totalCount: number
  allItems: readonly BotMenuItem[]
  isKm: boolean
  canUndo: boolean
  onUpdate: (
    patch: Partial<Pick<BotMenuItem, "label" | "span" | "replyText" | "url">>
  ) => void
  onChangeAction: (nextAction: BotMenuAction) => void
  onMove: (direction: -1 | 1) => void
  onDelete: () => void
  onRevert: () => void
  onDone: () => void
}

function BotButtonEditorBody({
  item,
  index,
  totalCount,
  allItems,
  isKm,
  withPortal,
  labelInputRef,
  onUpdate,
  onChangeAction,
  onMove,
  onDone,
}: Pick<
  BotButtonEditorProps,
  | "item"
  | "index"
  | "totalCount"
  | "allItems"
  | "isKm"
  | "onUpdate"
  | "onChangeAction"
  | "onMove"
  | "onDone"
> & {
  withPortal: boolean
  labelInputRef: React.RefObject<HTMLInputElement | null>
}) {
  const baseId = React.useId()
  const issues = getMenuItemIssues(item, index, allItems, {
    isKm,
  })
  const effectiveSpan = getEffectiveSpan(item, index)
  const valid = isMenuItemValid(item)
  const labelIsKm = containsKhmer(item.label)

  return (
    <div className="flex flex-col gap-3">
      <Input
        ref={labelInputRef}
        id={`${baseId}-label`}
        label={isKm ? "អក្សរប៊ូតុង" : "Button label"}
        maxLength={32}
        placeholder={isKm ? "ឧ. មើលទំនិញ" : "Browse products"}
        error={Boolean(issues.labelError)}
        errorMessage={issues.labelError}
        value={item.label}
        onChange={(event) => onUpdate({ label: event.target.value })}
        onKeyDown={(event) => {
          if (event.key === "Enter" && valid) {
            event.preventDefault()
            onDone()
          }
        }}
        className={cn(labelIsKm && "leading-relaxed")}
      />

      <div className="flex flex-col gap-1.5">
        <span className="text-body-mini-medium text-text-secondary">
          {isKm ? "សកម្មភាព" : "Action"}
        </span>
        <BotActionSelect
          value={item.action}
          onValueChange={onChangeAction}
          isKm={isKm}
          withPortal={withPortal}
          ariaLabel={isKm ? "ជ្រើសរើសសកម្មភាពប៊ូតុង" : "Button action"}
        />
      </div>

      {item.action === "reply" ? (
        <Textarea
          id={`${baseId}-reply`}
          label={isKm ? "សារឆ្លើយតប" : "Reply message"}
          rows={3}
          maxLength={500}
          placeholder={
            isKm
              ? "បើករៀងរាល់ថ្ងៃ 7:00 AM – 8:00 PM..."
              : "Open daily 7:00 AM – 8:00 PM..."
          }
          error={Boolean(issues.replyError)}
          errorMessage={issues.replyError}
          value={item.replyText ?? ""}
          onChange={(event) => onUpdate({ replyText: event.target.value })}
          contentClassName={cn(
            containsKhmer(item.replyText ?? "") && "leading-relaxed"
          )}
        />
      ) : null}

      {item.action === "url" ? (
        <Input
          id={`${baseId}-url`}
          type="url"
          label={isKm ? "តំណ URL ខាងក្រៅ" : "Destination URL"}
          maxLength={500}
          placeholder="https://maps.google.com/..."
          error={Boolean(issues.urlError)}
          errorMessage={issues.urlError}
          value={item.url ?? ""}
          onChange={(event) => onUpdate({ url: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter" && valid) {
              event.preventDefault()
              onDone()
            }
          }}
        />
      ) : null}

      {issues.warnings.length > 0 ? (
        <div
          role="note"
          className="flex items-start gap-2 rounded-lg border border-amber-border bg-amber-muted-fill px-2.5 py-2 text-body-mini-regular text-amber-emphasis"
        >
          <HugeiconsIcon
            icon={Alert02Icon}
            strokeWidth={2}
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            {issues.warnings.map((warning) => (
              <span key={warning} className="wrap-break-word">
                {warning}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-body-mini-medium text-text-secondary">
            {isKm ? "ទំហំប៊ូតុង" : "Button width"}
          </span>
          <SegmentedToggleGroup.Root
            size="small"
            value={effectiveSpan}
            onValueChange={(next) => onUpdate({ span: next as BotMenuSpan })}
            aria-label={isKm ? "ទំហំប៊ូតុង" : "Button width"}
            className="w-full"
          >
            <SegmentedToggleGroup.Item value="half" className="flex-1">
              {isKm ? "ពាក់កណ្តាល" : "Half"}
            </SegmentedToggleGroup.Item>
            <SegmentedToggleGroup.Item value="full" className="flex-1">
              {isKm ? "ពេញ" : "Full"}
            </SegmentedToggleGroup.Item>
          </SegmentedToggleGroup.Root>
        </div>

        <div className="flex shrink-0 flex-col gap-1">
          <span className="text-body-mini-medium text-text-secondary">
            {isKm ? "លំដាប់" : "Order"}
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              mode="secondary"
              size="icon"
              disabled={index <= 0}
              aria-label={isKm ? "រំកិលឡើង" : "Move button up"}
              iconStart={
                <HugeiconsIcon
                  icon={ArrowUpIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={() => onMove(-1)}
            />
            <Button
              type="button"
              mode="secondary"
              size="icon"
              disabled={index >= totalCount - 1}
              aria-label={isKm ? "រំកិលចុះ" : "Move button down"}
              iconStart={
                <HugeiconsIcon
                  icon={ArrowDownIcon}
                  strokeWidth={2}
                  aria-hidden="true"
                />
              }
              onClick={() => onMove(1)}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

function BotButtonEditorFooter({
  totalCount,
  isKm,
  canUndo,
  valid,
  onDelete,
  onRevert,
  onDone,
}: {
  totalCount: number
  isKm: boolean
  canUndo: boolean
  valid: boolean
  onDelete: () => void
  onRevert: () => void
  onDone: () => void
}) {
  return (
    <div className="flex w-full items-center justify-between gap-2">
      <div className="flex items-center gap-1">
        {totalCount > 1 ? (
          <Button
            type="button"
            mode="ghost"
            size="small"
            iconStart={
              <HugeiconsIcon
                icon={Delete02Icon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
            onClick={onDelete}
            className="text-red-emphasis"
          >
            {isKm ? "លុប" : "Delete"}
          </Button>
        ) : null}
        {canUndo ? (
          <Button
            type="button"
            mode="ghost"
            size="icon"
            aria-label={isKm ? "ត្រឡប់ដូចដើម" : "Reset changes"}
            iconStart={
              <HugeiconsIcon
                icon={RotateLeft01Icon}
                strokeWidth={2}
                aria-hidden="true"
              />
            }
            onClick={onRevert}
          />
        ) : null}
      </div>
      <Button
        type="button"
        mode="primary"
        size="small"
        disabled={!valid}
        onClick={onDone}
      >
        {isKm ? "រួចរាល់" : "Done"}
      </Button>
    </div>
  )
}

export function BotButtonEditorPopover({
  open,
  onOpenChange,
  item,
  index,
  totalCount,
  allItems,
  isKm,
  canUndo,
  onUpdate,
  onChangeAction,
  onMove,
  onDelete,
  onRevert,
  onDone,
  children,
}: BotButtonEditorProps & { children: React.ReactNode }) {
  const labelInputRef = React.useRef<HTMLInputElement | null>(null)
  const valid = isMenuItemValid(item)

  return (
    <Popover modal open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="left"
        align="center"
        sideOffset={12}
        collisionPadding={16}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          labelInputRef.current?.focus()
        }}
        className="w-80 overflow-visible p-3.5"
      >
        <BotButtonEditorBody
          item={item}
          index={index}
          totalCount={totalCount}
          allItems={allItems}
          isKm={isKm}
          withPortal={false}
          labelInputRef={labelInputRef}
          onUpdate={onUpdate}
          onChangeAction={onChangeAction}
          onMove={onMove}
          onDone={onDone}
        />
        <div className="border-t border-border-gray pt-2.5">
          <BotButtonEditorFooter
            totalCount={totalCount}
            isKm={isKm}
            canUndo={canUndo}
            valid={valid}
            onDelete={onDelete}
            onRevert={onRevert}
            onDone={onDone}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function BotButtonEditorDrawer({
  open,
  onOpenChange,
  item,
  index,
  totalCount,
  allItems,
  isKm,
  canUndo,
  onUpdate,
  onChangeAction,
  onMove,
  onDelete,
  onRevert,
  onDone,
}: BotButtonEditorProps) {
  const labelInputRef = React.useRef<HTMLInputElement | null>(null)
  const valid = isMenuItemValid(item)

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent
        onOpenAutoFocus={() => {
          window.requestAnimationFrame(() => {
            labelInputRef.current?.focus()
          })
        }}
      >
        <DrawerHeader>
          <DrawerTitle>
            {isKm ? "កែសម្រួលប៊ូតុង" : "Edit button"}
          </DrawerTitle>
          <DrawerDescription>
            {isKm
              ? "ប៊ូតុងអាប់ដេតភ្លាមៗនៅក្នុងការមើលជាមុន"
              : "Changes update the live Telegram preview immediately."}
          </DrawerDescription>
        </DrawerHeader>
        <div className="overflow-y-auto px-5 pb-3">
          <BotButtonEditorBody
            item={item}
            index={index}
            totalCount={totalCount}
            allItems={allItems}
            isKm={isKm}
            withPortal
            labelInputRef={labelInputRef}
            onUpdate={onUpdate}
            onChangeAction={onChangeAction}
            onMove={onMove}
            onDone={onDone}
          />
        </div>
        <DrawerFooter className="border-t border-border-gray pt-3">
          <BotButtonEditorFooter
            totalCount={totalCount}
            isKm={isKm}
            canUndo={canUndo}
            valid={valid}
            onDelete={onDelete}
            onRevert={onRevert}
            onDone={onDone}
          />
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
