'use client';

import {
  createContext,
  useContext,
  type ComponentProps,
  type ReactNode,
} from 'react';
import Link, { type LinkProps } from 'next/link';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { useHorizontalScrollCue } from '@workspace/ui/components/ui/tabs';
import { composePointerFocusProps } from '@workspace/ui/lib/pointer-focus';
import { cn } from '@workspace/ui/lib/utils';

export type SegmentedTabsSize = 'micro' | 'small' | 'regular' | 'large';

const SEGMENTED_SIZE_CLASSES: Record<SegmentedTabsSize, string> = {
  micro: 'h-6 rounded-sm px-1.5 text-body-micro-medium [&_svg]:size-3',
  small: 'h-7 rounded-sm px-2 text-body-mini-medium [&_svg]:size-3.5',
  regular: 'h-8 rounded-md px-2.5 text-body-small-medium [&_svg]:size-4',
  large: 'h-9 rounded-md px-3 text-body-regular-medium [&_svg]:size-4',
};

const SegmentedTabsSizeContext = createContext<SegmentedTabsSize>('regular');

const SEGMENTED_PILL_CLASSES =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 text-text-secondary whitespace-nowrap select-none outline-none transition-[background-color,color,box-shadow] duration-150 ease-out motion-reduce:transition-none hover:text-text-primary focus-visible:not-data-[pointer-focus]:ring-2 focus-visible:ring-inset focus-visible:not-data-[pointer-focus]:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0';

export type SegmentedTabsRootProps = ComponentProps<typeof TabsPrimitive.Root> & {
  size?: SegmentedTabsSize;
};

/** Pill-styled tabs root built on Radix Tabs primitives. */
function SegmentedTabsRoot({
  size = 'regular',
  className,
  ...props
}: SegmentedTabsRootProps) {
  return (
    <SegmentedTabsSizeContext.Provider value={size}>
      <TabsPrimitive.Root
        data-slot="segmented-tabs"
        data-size={size}
        className={cn(className)}
        {...props}
      />
    </SegmentedTabsSizeContext.Provider>
  );
}

export type SegmentedTabsListProps = ComponentProps<typeof TabsPrimitive.List>;

/** Row of pill-styled segmented tab triggers. */
function SegmentedTabsList({ className, ref, ...props }: SegmentedTabsListProps) {
  const { setRef, scrollMaskClass } = useHorizontalScrollCue<HTMLDivElement>(ref);

  return (
    <TabsPrimitive.List
      ref={setRef}
      data-slot="segmented-tabs-list"
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        scrollMaskClass,
        className,
      )}
      {...props}
    />
  );
}

export type SegmentedTabsTriggerProps = ComponentProps<
  typeof TabsPrimitive.Trigger
>;

/** Individual pill tab trigger filling with a control surface when active. */
function SegmentedTabsTrigger({
  size,
  className,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: SegmentedTabsTriggerProps & { size?: SegmentedTabsSize }) {
  const inheritedSize = useContext(SegmentedTabsSizeContext);
  const resolvedSize = size ?? inheritedSize;

  return (
    <TabsPrimitive.Trigger
      data-slot="segmented-tabs-trigger"
      data-size={resolvedSize}
      className={cn(
        SEGMENTED_PILL_CLASSES,
        SEGMENTED_SIZE_CLASSES[resolvedSize],
        'data-[state=active]:bg-control-selected data-[state=active]:text-text-primary',
        className,
      )}
      {...props}
      {...composePointerFocusProps({ onPointerDown, onKeyDown, onFocus, onBlur })}
    />
  );
}

export type SegmentedTabsContentProps = ComponentProps<
  typeof TabsPrimitive.Content
>;

/** Content panel associated with a matching `SegmentedTabs.Trigger`. */
function SegmentedTabsContent({
  className,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: SegmentedTabsContentProps) {
  return (
    <TabsPrimitive.Content
      data-slot="segmented-tabs-content"
      className={cn(
        'outline-none focus-visible:not-data-[pointer-focus]:rounded-sm focus-visible:not-data-[pointer-focus]:ring-2 focus-visible:not-data-[pointer-focus]:ring-ring',
        className,
      )}
      {...props}
      {...composePointerFocusProps({ onPointerDown, onKeyDown, onFocus, onBlur })}
    />
  );
}

const SegmentedTabs = Object.assign(SegmentedTabsRoot, {
  Root: SegmentedTabsRoot,
  List: SegmentedTabsList,
  Trigger: SegmentedTabsTrigger,
  Content: SegmentedTabsContent,
});

interface SegmentedToggleGroupContextValue {
  value: string;
  onValueChange?: (value: string) => void;
  size: SegmentedTabsSize;
}

const SegmentedToggleGroupContext =
  createContext<SegmentedToggleGroupContextValue | null>(null);

export interface SegmentedToggleGroupRootProps extends ComponentProps<'div'> {
  /** Value of the selected item. */
  value: string;
  /** Called with the item value when the user selects a different button item. */
  onValueChange?: (value: string) => void;
  /** Pill size shared by items. */
  size?: SegmentedTabsSize;
  /** Accessible name for the group. */
  'aria-label'?: string;
}

/** Pill-styled view switcher rendering a `role="group"` of toggle buttons or links. */
function SegmentedToggleGroupRoot({
  value,
  onValueChange,
  size = 'regular',
  className,
  children,
  ref,
  ...props
}: SegmentedToggleGroupRootProps) {
  const { setRef, scrollMaskClass } = useHorizontalScrollCue<HTMLDivElement>(ref);

  return (
    <SegmentedToggleGroupContext.Provider value={{ value, onValueChange, size }}>
      <div
        ref={setRef}
        role="group"
        data-slot="segmented-toggle-group"
        data-size={size}
        className={cn(
          'inline-flex max-w-full items-center gap-1.5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
          scrollMaskClass,
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </SegmentedToggleGroupContext.Provider>
  );
}

export interface SegmentedToggleGroupItemProps
  extends Omit<ComponentProps<'button'>, 'value' | 'children'> {
  /** Value that selects this item. */
  value: string;
  /** Item label. */
  children: ReactNode;
  /** Optional item size override. */
  size?: SegmentedTabsSize;
  /** Renders the item as a link to this URL. */
  href?: string;
  /** Route prefetch for link items, passed to Next.js Link. */
  prefetch?: LinkProps['prefetch'];
}

/** Toggle button or navigation link inside `SegmentedToggleGroup.Root`. */
function SegmentedToggleGroupItem({
  value,
  children,
  size,
  href,
  prefetch,
  className,
  onClick,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  disabled,
  ...props
}: SegmentedToggleGroupItemProps) {
  const context = useContext(SegmentedToggleGroupContext);
  const isSelected = context?.value === value;
  const resolvedSize = size ?? context?.size ?? 'regular';

  const classes = cn(
    SEGMENTED_PILL_CLASSES,
    SEGMENTED_SIZE_CLASSES[resolvedSize],
    'aria-pressed:bg-control-selected aria-pressed:text-text-primary data-[active=true]:bg-control-selected data-[active=true]:text-text-primary',
    className,
  );

  if (href !== undefined) {
    return (
      <Link
        href={href}
        prefetch={prefetch}
        data-slot="segmented-toggle-group-item"
        data-size={resolvedSize}
        data-active={isSelected ? 'true' : undefined}
        aria-current={isSelected ? 'page' : undefined}
        className={cn(classes, 'no-underline')}
        {...composePointerFocusProps<HTMLAnchorElement>({})}
      >
        {children}
      </Link>
    );
  }

  return (
    <button
      type="button"
      data-slot="segmented-toggle-group-item"
      data-size={resolvedSize}
      data-active={isSelected ? 'true' : undefined}
      aria-pressed={isSelected}
      disabled={disabled}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented && !isSelected) {
          context?.onValueChange?.(value);
        }
      }}
      className={classes}
      {...props}
      {...composePointerFocusProps({ onPointerDown, onKeyDown, onFocus, onBlur })}
    >
      {children}
    </button>
  );
}

const SegmentedToggleGroup = Object.assign(SegmentedToggleGroupRoot, {
  Root: SegmentedToggleGroupRoot,
  Item: SegmentedToggleGroupItem,
});

export {
  SegmentedTabs,
  SegmentedTabsRoot,
  SegmentedTabsList,
  SegmentedTabsTrigger,
  SegmentedTabsContent,
  SegmentedToggleGroup,
  SegmentedToggleGroupRoot,
  SegmentedToggleGroupItem,
};
