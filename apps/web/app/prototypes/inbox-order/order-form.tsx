"use client"

import { useId, type ReactNode } from "react"

import { Badge } from "@workspace/ui/components/ui/badge"
import { Button } from "@workspace/ui/components/ui/button"
import { Checkbox } from "@workspace/ui/components/ui/checkbox"
import { Input } from "@workspace/ui/components/ui/input"
import { SearchField } from "@workspace/ui/components/ui/search-field"
import { Textarea } from "@workspace/ui/components/ui/textarea"

import { cn } from "@/lib/utils"

import {
  FREE_OVER_LABEL,
  ORDER_SOURCE,
  PAST_ORDERS,
  SAVED_ADDRESS,
  catalogById,
  communeNames,
  computeTotals,
  districtNames,
  filterCatalog,
  formatMoney,
  provinceNames,
  sendBlocker,
} from "./order-model"
import type { OrderDraftController } from "./use-order-draft"

const SELECT_CLASS =
  "h-8 w-full rounded-md border border-border-gray bg-bg-primary px-2 text-body-small-regular text-text-primary transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"

const PRESSABLE =
  "transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none active:scale-[0.97]"

export function PastOrders({ className }: { className?: string }) {
  return (
    <section className={cn("shrink-0 px-3 py-2", className)}>
      <p className="text-body-small-medium text-text-primary">Past orders</p>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {PAST_ORDERS.map((order) => (
          <li
            key={order.code}
            className="flex items-center gap-2 text-body-mini-regular"
          >
            <span className="text-body-mini-medium text-text-primary tabular-nums">
              {order.code}
            </span>
            <Badge
              title={order.status}
              type={order.status === "Completed" ? "green" : "gray"}
              size="micro"
            />
            <span className="ml-auto text-text-primary tabular-nums">
              {formatMoney(order.total)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function OrderFields({ state }: { state: OrderDraftController }) {
  const { draft } = state
  const hits = filterCatalog(state.search)
  const feeLocked = draft.fulfillment === "pickup" || draft.freeShipping

  return (
    <div className="flex flex-col gap-4">
      <Section title="Customer">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Full name"
            size="small"
            value={draft.name}
            onChange={(event) => state.setName(event.target.value)}
            inputClassName="leading-relaxed"
          />
          <Input
            label="Phone"
            size="small"
            type="tel"
            value={draft.phone}
            onChange={(event) => state.setPhone(event.target.value)}
          />
        </div>
      </Section>

      <Section title="Address">
        <Choice
          label="Address"
          value={draft.addressMode}
          options={[
            { value: "saved", label: "Saved address" },
            { value: "new", label: "New address" },
          ]}
          onChange={state.setAddressMode}
        />
        {draft.addressMode === "saved" ? (
          <p className="text-body-small-regular text-text-primary">
            {SAVED_ADDRESS}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldSelect
              label="Province"
              value={draft.province}
              options={provinceNames()}
              onChange={state.setProvince}
            />
            <FieldSelect
              label="District"
              value={draft.district}
              options={districtNames(draft.province)}
              onChange={state.setDistrict}
            />
            <FieldSelect
              label="Commune"
              value={draft.commune}
              options={communeNames(draft.province, draft.district)}
              onChange={state.setCommune}
              className="sm:col-span-2"
            />
            <Input
              label="Street"
              size="small"
              value={draft.street}
              placeholder="Street, house, or landmark"
              onChange={(event) => state.setStreet(event.target.value)}
              className="sm:col-span-2"
            />
          </div>
        )}
      </Section>

      <Section id="inbox-order-products" title="Products">
        <SearchField
          aria-label="Search products"
          placeholder="Search products"
          size="small"
          value={state.search}
          onChange={(event) => state.setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            state.addFromSearch()
          }}
          clearLabel="Clear product search"
        />
        {state.notice ? (
          <p
            className={cn(
              "text-body-mini-regular",
              state.notice === "Out of stock"
                ? "text-red-emphasis"
                : "text-amber-emphasis"
            )}
          >
            {state.notice}
          </p>
        ) : null}
        {hits.length === 0 ? (
          <p className="text-body-mini-regular text-text-secondary">
            No matching product
          </p>
        ) : (
          <ul className="flex flex-col">
            {hits.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  disabled={item.stock <= 0}
                  onClick={() => state.addVariant(item.id)}
                  className={cn(
                    "flex w-full items-start justify-between gap-3 rounded-md px-2 py-1.5 text-left",
                    PRESSABLE,
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-bg-secondary",
                    item.stock <= 0 && "cursor-not-allowed"
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-body-small-medium text-text-primary">
                      {item.product}
                    </span>
                    <span
                      className={cn(
                        "block text-body-mini-regular text-text-secondary",
                        item.khmer && "leading-relaxed"
                      )}
                    >
                      {item.variant}
                      {item.khmer ? ` · ${item.khmer}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-body-small-medium text-text-primary tabular-nums">
                      {formatMoney(item.price)}
                    </span>
                    <span
                      className={cn(
                        "block text-body-mini-regular tabular-nums",
                        item.stock > 0
                          ? "text-text-secondary"
                          : "text-red-emphasis"
                      )}
                    >
                      {item.stock > 0 ? `${item.stock} in stock` : "Out of stock"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <ul className="flex flex-col gap-3">
          {draft.lines.map((line) => {
            const item = catalogById(line.variantId)
            if (!item) return null
            return (
              <li key={line.key} className="flex flex-col gap-2">
                <div className="min-w-0">
                  <p className="text-body-small-medium text-text-primary">
                    {item.product}
                    <span className="text-body-small-regular text-text-secondary">
                      {" "}
                      · {item.variant}
                    </span>
                  </p>
                  {item.khmer ? (
                    <p className="text-body-mini-regular leading-relaxed text-text-secondary">
                      {item.khmer}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <Input
                    label="Qty"
                    size="small"
                    type="number"
                    min={1}
                    max={item.stock}
                    inputMode="numeric"
                    value={line.qty}
                    onChange={(event) => state.setQty(line.key, event.target.value)}
                    className="w-20"
                  />
                  <Input
                    label="Price"
                    size="small"
                    inputMode="decimal"
                    value={state.priceInputs[line.key] ?? ""}
                    onChange={(event) => state.setPrice(line.key, event.target.value)}
                    onBlur={() => state.commitPrice(line.key)}
                    className="w-24"
                  />
                  <p className="pb-1.5 text-body-small-medium text-text-primary tabular-nums">
                    {formatMoney(line.qty * line.unitPrice)}
                  </p>
                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    className="ml-auto"
                    onClick={() => state.removeLine(line.key)}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      </Section>

      <Section title="Delivery">
        <Choice
          label="Fulfillment"
          value={draft.fulfillment}
          options={[
            { value: "delivery", label: "Delivery" },
            { value: "pickup", label: "Pickup at BKK1" },
          ]}
          onChange={state.setFulfillment}
        />
        <div className="flex flex-wrap items-end gap-3">
          <Input
            label="Delivery fee"
            size="small"
            inputMode="decimal"
            value={draft.deliveryFee}
            disabled={feeLocked}
            onChange={(event) => state.setDeliveryFee(event.target.value)}
            onBlur={state.commitDeliveryFee}
            className="w-28"
          />
          <Checkbox
            checked={draft.freeShipping}
            disabled={draft.fulfillment === "pickup"}
            disablePadding
            onCheckedChange={(checked) => state.setFreeShipping(checked === true)}
          >
            Free shipping
          </Checkbox>
        </div>
        <p className="text-body-mini-regular text-text-secondary">
          {FREE_OVER_LABEL}
        </p>
      </Section>

      <Section title="Payment">
        <Input
          label="Discount"
          size="small"
          inputMode="decimal"
          value={draft.discount}
          onChange={(event) => state.setDiscount(event.target.value)}
          onBlur={state.commitDiscount}
          className="w-28"
        />
        <Choice
          label="Payment method"
          value={draft.payment}
          options={[
            { value: "aba", label: "ABA PayWay" },
            { value: "khqr", label: "KHQR" },
            { value: "cod", label: "Cash on delivery" },
          ]}
          onChange={state.setPayment}
        />
      </Section>

      <Section title="Note">
        <Textarea
          aria-label="Note"
          size="small"
          fieldSizing={false}
          value={draft.note}
          placeholder="Ice level, gate code, or the deal you agreed"
          onChange={(event) => state.setNote(event.target.value)}
          contentClassName="min-h-16"
        />
      </Section>

      <Section title="Status">
        <Choice
          label="Status"
          value={draft.status}
          options={[
            { value: "new", label: "New" },
            { value: "confirmed", label: "Confirmed" },
          ]}
          onChange={state.setStatus}
        />
        <p className="text-body-mini-regular text-text-secondary">
          Source{" "}
          <span className="text-text-primary">{ORDER_SOURCE}</span>
        </p>
      </Section>
    </div>
  )
}

export function OrderActions({
  state,
  primaryLabel,
  onPrimary,
}: {
  state: OrderDraftController
  primaryLabel: string
  onPrimary: () => void
}) {
  const blockerId = useId()
  const totals = computeTotals(state.draft)
  const blocker = sendBlocker(state.draft)
  const describedBy = blocker ? blockerId : undefined

  return (
    <div className="shrink-0 border-t border-border-gray px-3 py-2">
      <div className="flex flex-col gap-1">
        <MoneyRow label="Subtotal" value={formatMoney(totals.subtotal)} />
        <MoneyRow label="Discount" value={formatMoney(totals.discount)} />
        <MoneyRow
          label={state.draft.fulfillment === "pickup" ? "Pickup" : "Delivery"}
          value={formatMoney(totals.delivery)}
        />
        <MoneyRow label="Total" value={formatMoney(totals.total)} strong />
        <MoneyRow label="Still to collect" value={formatMoney(totals.codDue)} strong />
      </div>
      {blocker ? (
        <p id={blockerId} className="mt-2 text-body-mini-regular text-red-emphasis">
          {blocker}
        </p>
      ) : null}
      <div className="mt-2 flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            mode="secondary"
            size="small"
            disabled={blocker !== null}
            aria-describedby={describedBy}
            onClick={state.postPayment}
          >
            Send payment link
          </Button>
          <Button
            type="button"
            mode="tertiary"
            size="small"
            disabled={blocker !== null}
            aria-describedby={describedBy}
            onClick={state.postSummary}
          >
            Copy into chat
          </Button>
        </div>
        <Button
          type="button"
          mode="primary"
          size="small"
          className="w-full"
          disabled={blocker !== null}
          aria-describedby={describedBy}
          onClick={onPrimary}
        >
          {primaryLabel}
        </Button>
      </div>
    </div>
  )
}

function Section({
  id,
  title,
  children,
}: {
  id?: string
  title: string
  children: ReactNode
}) {
  return (
    <section id={id} className="flex flex-col gap-2">
      <p className="text-body-small-medium text-text-primary">{title}</p>
      {children}
    </section>
  )
}

function MoneyRow({
  label,
  value,
  strong = false,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span
        className={cn(
          "text-body-small-regular",
          strong ? "text-text-primary" : "text-text-secondary"
        )}
      >
        {label}
      </span>
      <span
        className={cn(
          "text-text-primary tabular-nums",
          strong ? "text-body-small-medium" : "text-body-small-regular"
        )}
      >
        {value}
      </span>
    </div>
  )
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "h-7 rounded-md border px-2 text-body-mini-medium",
              PRESSABLE,
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "border-blue-border bg-blue-muted-fill text-blue-emphasis"
                : "border-border-gray bg-bg-primary text-text-secondary [@media(hover:hover)_and_(pointer:fine)]:hover:bg-bg-secondary"
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function FieldSelect({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
  className?: string
}) {
  const id = useId()
  return (
    <label htmlFor={id} className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-body-mini-medium text-text-secondary">{label}</span>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={SELECT_CLASS}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}
