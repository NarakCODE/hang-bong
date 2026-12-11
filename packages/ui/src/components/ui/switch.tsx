"use client"

import { useId, type ComponentProps } from "react"
import { Switch as SwitchPrimitive } from "radix-ui"
import { Spinner } from "@workspace/ui/components/ui/spinner"
import { cn } from "@workspace/ui/lib/utils"

export type SwitchSize = "default" | "sm" | "lg"
export type SwitchColor = "default" | "green"

export interface SwitchProps extends Omit<
  ComponentProps<typeof SwitchPrimitive.Root>,
  "color"
> {
  /** Label text displayed next to the switch. */
  title?: string
  /** Removes the raised control surface shadow and hover background for menus and lists. */
  slim?: boolean
  /** Track and thumb size scale. */
  size?: SwitchSize
  /** Fill color of the checked track. */
  color?: SwitchColor
  /** Disables the switch, shows a spinner inside the thumb, and sets `aria-busy`. */
  isLoading?: boolean
  /** Additional CSS classes applied to the label text. */
  labelClassName?: string
  /** Additional CSS classes applied specifically to the switch track when `title` is used. */
  trackClassName?: string
  /** Additional CSS classes applied to the root element (wrapper when `title` is set, track otherwise). */
  className?: string
}

const TRACK_SIZE_CLASSES: Record<SwitchSize, string> = {
  // 16x28px track, 12px thumb — omit I/O glyphs at this micro scale
  sm: "h-4 w-7 before:hidden after:hidden",
  // 20x36px track, 16px thumb — 18px remaining gap (midpoint 9px)
  default:
    "h-5 w-9 before:start-(--switch-on-start-default) before:h-1.5 before:w-(--switch-on-width-default) after:end-(--switch-off-end-default) after:size-1.75",
  // 28x48px track, 24px thumb — 22px remaining gap (midpoint 11px)
  lg: "h-7 w-12 before:start-2.5 before:h-2.5 before:w-0.5 after:end-(--switch-off-end-lg) after:size-2.25",
}

const THUMB_SIZE_CLASSES: Record<SwitchSize, string> = {
  sm: "[--thumb-h:12px] [--thumb-w:12px] [--travel:12px] [--stretch:2px]",
  default: "[--thumb-h:16px] [--thumb-w:16px] [--travel:16px] [--stretch:3px]",
  lg: "[--thumb-h:24px] [--thumb-w:24px] [--travel:20px] [--stretch:4px]",
}

/** Tactile toggle switch with inset track depth, sculpted thumb, press-stretch physics, slim mode, and loading state. */
function Switch({
  title,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled = false,
  required,
  name,
  value = "on",
  slim = false,
  size = "default",
  color = "default",
  isLoading = false,
  labelClassName,
  trackClassName,
  className,
  id,
  ...props
}: SwitchProps) {
  const generatedId = useId()
  const resolvedId = id ?? generatedId
  const isDisabled = disabled || isLoading

  const trackControl = (
    <SwitchPrimitive.Root
      id={resolvedId}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={onCheckedChange}
      disabled={isDisabled}
      required={required}
      name={name}
      value={value}
      aria-busy={isLoading || undefined}
      data-slot="switch-root"
      data-size={size}
      data-color={color}
      data-loading={isLoading ? "true" : undefined}
      className={cn(
        // Base geometry & concentric pill shell
        "group/switch relative inline-flex shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors duration-200 ease-out outline-none motion-reduce:transition-none",
        // Focus ring kept strictly separate from track inset shadows
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-bg-base",
        // Disabled vs loading legibility
        "disabled:cursor-not-allowed disabled:opacity-45 data-[loading=true]:opacity-80",
        // Recessed track well (light & dark hairline + inset depth)
        "data-[state=unchecked]:bg-fill-quaternary data-[state=unchecked]:shadow-switch-track-unchecked",
        "not-disabled:data-[state=unchecked]:hover:bg-fill-tertiary",
        "data-[state=checked]:shadow-switch-track-checked",
        color === "green"
          ? "data-[state=checked]:bg-fill-green"
          : "data-[state=checked]:bg-fill-primary",
        // On (|) track indicator
        'before:pointer-events-none before:absolute before:top-1/2 before:-translate-y-1/2 before:rounded-full before:bg-white/85 before:transition-opacity before:duration-150 before:content-[""] data-[state=unchecked]:before:opacity-0 motion-reduce:before:transition-none',
        // Off (O) track indicator
        'after:pointer-events-none after:absolute after:top-1/2 after:-translate-y-1/2 after:rounded-full after:border-(length:--switch-off-border-width) after:border-text-tertiary/60 after:transition-opacity after:duration-150 after:content-[""] data-[state=checked]:after:opacity-0 motion-reduce:after:transition-none',
        TRACK_SIZE_CLASSES[size],
        title ? trackClassName : cn(trackClassName, className)
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className={cn(
          // Physical sculpted thumb with top specular edge + layered ambient shadow
          "pointer-events-none relative z-10 flex shrink-0 items-center justify-center rounded-full bg-linear-to-b from-switch-thumb-top to-switch-thumb-bottom shadow-switch-thumb",
          // Animate Tailwind v4 standalone `translate` + `width`
          "h-(--thumb-h) w-(--thumb-w) transition-[translate,width] duration-250 ease-out motion-reduce:transition-none",
          // Checked travel (LTR & RTL safe)
          "data-[state=unchecked]:translate-x-0 data-[state=checked]:ltr:translate-x-(--travel) data-[state=checked]:rtl:-translate-x-(--travel)",
          // Inward tactile press-stretch (only when interactive)
          "group-not-disabled/switch:group-active/switch:w-[calc(var(--thumb-w)+var(--stretch))]",
          "group-not-disabled/switch:group-active/switch:data-[state=checked]:ltr:translate-x-[calc(var(--travel)-var(--stretch))]",
          "group-not-disabled/switch:group-active/switch:data-[state=checked]:rtl:-translate-x-[calc(var(--travel)-var(--stretch))]",
          THUMB_SIZE_CLASSES[size]
        )}
      >
        {isLoading ? (
          <span
            aria-hidden="true"
            className="flex size-full items-center justify-center p-0.5 text-neutral-600"
          >
            <Spinner speed="fast" className="size-full" />
          </span>
        ) : null}
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )

  if (!title) {
    return trackControl
  }

  return (
    <label
      htmlFor={resolvedId}
      data-slot="switch-wrapper"
      data-disabled={isDisabled ? "" : undefined}
      className={cn(
        // Optical alignment: tighter leading edge beside the control, slightly roomier trailing text edge
        "inline-flex items-center gap-2 rounded-md py-1 ps-2 pe-2.5 transition-colors duration-150 ease-out select-none motion-reduce:transition-none",
        isDisabled ? "cursor-not-allowed" : "cursor-pointer",
        slim && "p-0",
        !slim &&
          'shadow-low has-[[data-slot="switch-root"]:focus-visible]:shadow-low-focus',
        !slim && !isDisabled && "hover:bg-control-hover",
        className
      )}
    >
      {trackControl}
      <span
        title={title}
        className={cn(
          "min-w-0 flex-1 truncate text-body-small-medium select-none",
          isDisabled
            ? "cursor-not-allowed text-text-tertiary opacity-50"
            : "cursor-pointer text-text-primary",
          labelClassName
        )}
      >
        {title}
      </span>
    </label>
  )
}

export { Switch }
