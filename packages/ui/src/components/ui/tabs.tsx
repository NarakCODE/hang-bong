'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type MutableRefObject,
  type Ref,
} from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Tabs as TabsPrimitive } from 'radix-ui';
import { composePointerFocusProps } from '@workspace/ui/lib/pointer-focus';
import { cn } from '@workspace/ui/lib/utils';

const TabsOrientationContext = createContext<'horizontal' | 'vertical'>('horizontal');

/** Tracks horizontal scroll overflow to apply edge-fade cue classes without spawning a Y scrollbar. */
export function useHorizontalScrollCue<T extends HTMLElement>(
  forwardedRef?: Ref<T>,
  enabled = true,
) {
  const localRef = useRef<T | null>(null);
  const [scrollMaskClass, setScrollMaskClass] = useState<string>('');

  const setRef = useCallback(
    (node: T | null) => {
      localRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef && 'current' in forwardedRef) {
        (forwardedRef as MutableRefObject<T | null>).current = node;
      }
    },
    [forwardedRef],
  );

  useEffect(() => {
    if (!enabled) return;
    const el = localRef.current;
    if (!el) return;

    const update = () => {
      const hasOverflow = el.scrollWidth > el.clientWidth + 1;
      if (!hasOverflow) {
        setScrollMaskClass((prev) => (prev === '' ? prev : ''));
        return;
      }
      const canScrollLeft = el.scrollLeft > 1;
      const canScrollRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      const next =
        canScrollLeft && canScrollRight
          ? 'tabs-scroll-mask-both'
          : canScrollLeft
            ? 'tabs-scroll-mask-left'
            : canScrollRight
              ? 'tabs-scroll-mask-right'
              : '';
      setScrollMaskClass((prev) => (prev === next ? prev : next));
    };

    const rafId = window.requestAnimationFrame(update);
    el.addEventListener('scroll', update, { passive: true });
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', update);
      observer?.disconnect();
    };
  }, [enabled]);

  return { setRef, scrollMaskClass: enabled ? scrollMaskClass : '' };
}

export type TabsRootProps = ComponentProps<typeof TabsPrimitive.Root>;

/** Layered sections of content switched between using tab controls. */
function TabsRoot({
  className,
  orientation = 'horizontal',
  ...props
}: TabsRootProps) {
  return (
    <TabsOrientationContext.Provider value={orientation}>
      <TabsPrimitive.Root
        data-slot="tabs"
        data-orientation={orientation}
        orientation={orientation}
        className={cn(
          'group/tabs flex flex-col data-[orientation=vertical]:flex-row data-[orientation=vertical]:gap-4',
          className,
        )}
        {...props}
      />
    </TabsOrientationContext.Provider>
  );
}

export type TabsListSize = 'micro' | 'small' | 'regular' | 'large';

const tabsListVariants = cva(
  'group/tabs-list flex min-w-0 max-w-full items-center overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden group-data-[orientation=vertical]/tabs:flex-col group-data-[orientation=vertical]/tabs:items-stretch group-data-[orientation=vertical]/tabs:overflow-visible',
  {
    variants: {
      variant: {
        line: 'gap-4 group-data-[orientation=vertical]/tabs:gap-1',
        default:
          'inline-flex w-fit max-w-full rounded-md bg-bg-tertiary p-0.5 text-text-secondary dark:bg-bg-secondary',
      },
      size: {
        micro: '',
        small: '',
        regular: '',
        large: '',
      },
      divider: {
        none: '',
        bottom: 'border-b border-fill-quaternary',
      },
    },
    compoundVariants: [
      {
        variant: 'default',
        size: 'large',
        className: 'rounded-lg',
      },
    ],
    defaultVariants: {
      variant: 'line',
      size: 'regular',
      divider: 'none',
    },
  },
);

export interface TabsListProps
  extends ComponentProps<typeof TabsPrimitive.List>,
    VariantProps<typeof tabsListVariants> {}

/** Horizontal or vertical list of tab triggers. */
function TabsList({
  className,
  variant = 'line',
  size = 'regular',
  divider = 'none',
  loop = true,
  ref,
  ...props
}: TabsListProps) {
  const orientation = useContext(TabsOrientationContext);
  const { setRef, scrollMaskClass } = useHorizontalScrollCue<HTMLDivElement>(
    ref,
    orientation !== 'vertical',
  );

  return (
    <TabsPrimitive.List
      ref={setRef}
      data-slot="tabs-list"
      data-variant={variant}
      data-size={size}
      loop={loop}
      className={cn(tabsListVariants({ variant, size, divider }), scrollMaskClass, className)}
      {...props}
    />
  );
}

export type TabsTriggerProps = ComponentProps<typeof TabsPrimitive.Trigger>;

/** Interactive tab trigger with an active underline indicator. */
function TabsTrigger({
  className,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: TabsTriggerProps) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        'relative inline-flex h-10 shrink-0 cursor-pointer items-center justify-center whitespace-nowrap text-body-small-medium text-text-secondary select-none outline-none transition-[color,background-color,box-shadow] duration-150 ease-out motion-reduce:transition-none not-disabled:hover:text-text-primary focus-visible:not-data-[pointer-focus]:rounded-sm focus-visible:not-data-[pointer-focus]:ring-2 focus-visible:ring-inset focus-visible:not-data-[pointer-focus]:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=active]:text-text-primary [&_svg]:pointer-events-none [&_svg]:shrink-0',
        'group-data-[variant=line]/tabs-list:group-data-[size=micro]/tabs-list:h-8 group-data-[variant=line]/tabs-list:group-data-[size=regular]/tabs-list:h-11',
        'group-data-[variant=line]/tabs-list:before:pointer-events-none group-data-[variant=line]/tabs-list:before:absolute group-data-[variant=line]/tabs-list:before:bottom-0 group-data-[variant=line]/tabs-list:before:left-0 group-data-[variant=line]/tabs-list:before:h-0.5 group-data-[variant=line]/tabs-list:before:w-full group-data-[variant=line]/tabs-list:before:bg-transparent group-data-[variant=line]/tabs-list:before:transition-colors group-data-[variant=line]/tabs-list:before:duration-150 group-data-[variant=line]/tabs-list:before:ease-out group-data-[variant=line]/tabs-list:data-[state=active]:before:bg-fill-primary motion-reduce:group-data-[variant=line]/tabs-list:before:transition-none',
        'group-data-[orientation=vertical]/tabs:h-9 group-data-[orientation=vertical]/tabs:justify-start group-data-[orientation=vertical]/tabs:px-3 group-data-[orientation=vertical]/tabs:group-data-[variant=line]/tabs-list:before:inset-y-0 group-data-[orientation=vertical]/tabs:group-data-[variant=line]/tabs-list:before:bottom-auto group-data-[orientation=vertical]/tabs:group-data-[variant=line]/tabs-list:before:left-0 group-data-[orientation=vertical]/tabs:group-data-[variant=line]/tabs-list:before:h-full group-data-[orientation=vertical]/tabs:group-data-[variant=line]/tabs-list:before:w-0.5',
        'group-data-[variant=default]/tabs-list:h-7 group-data-[variant=default]/tabs-list:rounded-sm group-data-[variant=default]/tabs-list:px-2.5 group-data-[variant=default]/tabs-list:group-data-[size=micro]/tabs-list:h-5 group-data-[variant=default]/tabs-list:group-data-[size=micro]/tabs-list:px-1.5 group-data-[variant=default]/tabs-list:group-data-[size=micro]/tabs-list:text-body-micro-medium group-data-[variant=default]/tabs-list:group-data-[size=small]/tabs-list:h-6 group-data-[variant=default]/tabs-list:group-data-[size=small]/tabs-list:px-2 group-data-[variant=default]/tabs-list:group-data-[size=small]/tabs-list:text-body-mini-medium group-data-[variant=default]/tabs-list:group-data-[size=regular]/tabs-list:h-7 group-data-[variant=default]/tabs-list:group-data-[size=regular]/tabs-list:px-2.5 group-data-[variant=default]/tabs-list:group-data-[size=regular]/tabs-list:text-body-small-medium group-data-[variant=default]/tabs-list:group-data-[size=large]/tabs-list:h-8 group-data-[variant=default]/tabs-list:group-data-[size=large]/tabs-list:rounded-md group-data-[variant=default]/tabs-list:group-data-[size=large]/tabs-list:px-3 group-data-[variant=default]/tabs-list:group-data-[size=large]/tabs-list:text-body-regular-medium group-data-[variant=default]/tabs-list:data-[state=active]:bg-control-bg group-data-[variant=default]/tabs-list:data-[state=active]:shadow-low dark:group-data-[variant=default]/tabs-list:data-[state=active]:bg-bg-quaternary',
        className,
      )}
      {...props}
      {...composePointerFocusProps({ onPointerDown, onKeyDown, onFocus, onBlur })}
    />
  );
}

export type TabsContentProps = ComponentProps<typeof TabsPrimitive.Content>;

/** Content panel associated with a matching `Tabs.Trigger` value. */
function TabsContent({
  className,
  onPointerDown,
  onKeyDown,
  onFocus,
  onBlur,
  ...props
}: TabsContentProps) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn(
        'outline-none focus-visible:not-data-[pointer-focus]:rounded-sm focus-visible:not-data-[pointer-focus]:ring-2 focus-visible:not-data-[pointer-focus]:ring-ring',
        className,
      )}
      {...props}
      {...composePointerFocusProps({ onPointerDown, onKeyDown, onFocus, onBlur })}
    />
  );
}

const Tabs = Object.assign(TabsRoot, {
  Root: TabsRoot,
  List: TabsList,
  Trigger: TabsTrigger,
  Content: TabsContent,
});

export { Tabs, TabsRoot, TabsList, TabsTrigger, TabsContent, tabsListVariants };
