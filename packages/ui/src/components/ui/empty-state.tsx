'use client';

import {
  isValidElement,
  useSyncExternalStore,
  type AriaRole,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { Button } from '@workspace/ui/components/ui/button';
import { cn } from '@workspace/ui/lib/utils';

export type EmptyStateSize = 'page' | 'section' | 'inline';

const EMPTY_STATE_FIGURES = {
  'drop-files': '/empty/drop-files-figure.svg',
  'no-files': '/empty/no-files-figure.svg',
  'no-prompts': '/empty/no-prompts-figure.svg',
  'no-results': '/empty/no-results-figure.svg',
  'no-usage': '/empty/no-usage-figure.svg',
} as const;

export type EmptyStateFigureName = keyof typeof EMPTY_STATE_FIGURES;

const EMPTY_STATE_ICONS = {
  'drop-files': 'drop-files',
  'no-files': 'no-files',
  'no-prompts': 'no-prompts',
  'no-results': 'no-results',
  'no-usage': 'no-usage',
  documents: 'no-files',
  link: 'no-files',
  warning: 'no-results',
  info: 'no-results',
  search: 'no-results',
  plus: 'drop-files',
  refresh: 'no-files',
  folder: 'no-files',
  'file-text': 'no-files',
  archive: 'no-files',
  inbox: 'no-files',
  sparkles: 'no-prompts',
  globe: 'no-files',
  'chart-line': 'no-usage',
  'chart-pie': 'no-usage',
  leaderboard: 'no-usage',
  references: 'no-files',
  eye: 'no-results',
  tag: 'no-files',
  bookmark: 'no-files',
  calendar: 'no-usage',
  'calendar-days': 'no-usage',
  filter: 'no-results',
  sliders: 'no-results',
  settings: 'no-files',
  'check-circle': 'no-files',
  'close-circle': 'no-results',
  trash: 'no-files',
  'user-plus': 'no-files',
  share: 'no-prompts',
  download: 'drop-files',
  'external-link': 'no-files',
  star: 'no-files',
  list: 'no-files',
  'layout-grid': 'no-files',
  lock: 'no-files',
  mail: 'no-prompts',
  message: 'no-prompts',
  'message-square': 'no-prompts',
  'chat-bubbles': 'no-prompts',
  bell: 'no-prompts',
  clock: 'no-usage',
  database: 'no-files',
  box: 'no-files',
  package: 'no-files',
  shopping: 'no-files',
  clipboard: 'no-files',
  'clipboard-check': 'no-files',
  'wallet-content': 'no-usage',
  receipt: 'no-usage',
  'qr-code': 'drop-files',
  truck: 'no-files',
  layers: 'no-files',
  timeline: 'no-usage',
  'thumbs-up': 'no-usage',
  'triangle-warning': 'no-results',
  bot: 'no-prompts',
  house: 'no-files',
} as const satisfies Record<string, EmptyStateFigureName>;

export type EmptyStateIconName = keyof typeof EMPTY_STATE_ICONS;

export interface EmptyStateIconDescriptor {
  /** Named icon registered for EmptyState and ErrorState. */
  name: EmptyStateIconName | (string & {});
  /** Optional filled variant. */
  variant?: 'default' | 'filled';
  /** Additional classes applied to the SVG icon. */
  className?: string;
}

export type EmptyStateIconValue =
  | EmptyStateIconName
  | (string & {})
  | EmptyStateIconDescriptor
  | ReactNode;

export type IconValue = EmptyStateIconValue;

const SIZE_CLASSES: Record<EmptyStateSize, string> = {
  page: 'min-h-100 gap-4',
  section: 'min-h-37.5 gap-4',
  inline: 'gap-2 py-4',
};

const ICON_SIZE_CONFIG: Record<
  EmptyStateSize,
  {
    width: number;
    height: number;
    className: string;
    customNodeClassName: string;
  }
> = {
  page: {
    width: 176,
    height: 132,
    className: 'h-33 w-44',
    customNodeClassName: '[&_svg:not([class*="size-"])]:size-12',
  },
  section: {
    width: 144,
    height: 108,
    className: 'h-27 w-36',
    customNodeClassName: '[&_svg:not([class*="size-"])]:size-10',
  },
  inline: {
    width: 96,
    height: 72,
    className: 'h-18 w-24',
    customNodeClassName: '[&_svg:not([class*="size-"])]:size-8',
  },
};

const ANIMATE_STEP_BASE_CLASSES =
  'starting:opacity-0 starting:translate-y-1.5 transition-[opacity,translate] duration-250 ease-out motion-reduce:starting:translate-y-0 motion-reduce:transition-opacity motion-reduce:delay-0';

const ANIMATE_STAGGER_CLASSES = [
  `${ANIMATE_STEP_BASE_CLASSES} delay-[0ms]`,
  `${ANIMATE_STEP_BASE_CLASSES} delay-[40ms]`,
  `${ANIMATE_STEP_BASE_CLASSES} delay-[80ms]`,
  `${ANIMATE_STEP_BASE_CLASSES} delay-[120ms]`,
] as const;

/** Checks whether a ReactNode prop carries renderable content. */
function hasRenderableNode(value: ReactNode): boolean {
  return value !== undefined && value !== null && value !== false && value !== '';
}

/** Type guard distinguishing icon descriptor objects from React elements and nodes. */
function isEmptyStateIconDescriptor(
  value: EmptyStateIconValue,
): value is EmptyStateIconDescriptor {
  return (
    typeof value === 'object' &&
    value !== null &&
    !isValidElement(value) &&
    'name' in value &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

function subscribeThemePreset(callback: () => void) {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {};
  }
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme-preset'],
  });
  return () => observer.disconnect();
}

function getClientThemePreset(): 'blue' | 'carbon' {
  if (typeof document === 'undefined') return 'blue';
  return document.documentElement.getAttribute('data-theme-preset') === 'carbon'
    ? 'carbon'
    : 'blue';
}

function getServerThemePreset(): 'blue' | 'carbon' {
  return 'blue';
}

/** Resolves the static Nucleo SVG path for the active theme preset. */
export function resolveNucleoIconSrc(
  nucleoName: string,
  preset: 'blue' | 'carbon' = 'blue',
): string {
  return preset === 'carbon'
    ? `/nucleo/carbon/${nucleoName}.svg`
    : `/nucleo/${nucleoName}.svg`;
}

export interface NucleoIconProps
  extends Omit<ComponentProps<'img'>, 'src' | 'alt'> {
  /** Nucleo SVG filename without `.svg` extension. */
  name: string;
  /** Decorative icons default to empty alt text. */
  alt?: string;
}

/** Renders a Nucleo system icon SVG matched to the active theme preset. */
export function NucleoIcon({
  name,
  alt = '',
  className,
  decoding = 'async',
  ...props
}: NucleoIconProps) {
  const preset = useSyncExternalStore(
    subscribeThemePreset,
    getClientThemePreset,
    getServerThemePreset,
  );

  return (
    <img
      src={resolveNucleoIconSrc(name, preset)}
      alt={alt}
      aria-hidden={alt === '' ? true : undefined}
      decoding={decoding}
      className={cn('shrink-0 select-none', className)}
      {...props}
    />
  );
}

/** Resolves an empty-state figure or icon name to its `/empty/*.svg` path. */
export function resolveEmptyStateFigureSrc(name: string): string | null {
  if (!(name in EMPTY_STATE_ICONS)) return null;
  return EMPTY_STATE_FIGURES[EMPTY_STATE_ICONS[name as EmptyStateIconName]];
}

function renderEmptyStateFigure(
  name: string,
  size: EmptyStateSize,
  className?: string,
): ReactNode {
  const src = resolveEmptyStateFigureSrc(name);
  if (!src) return null;
  const iconConfig = ICON_SIZE_CONFIG[size];
  return (
    <img
      src={src}
      alt=""
      aria-hidden={true}
      width={iconConfig.width}
      height={iconConfig.height}
      decoding="async"
      data-slot="empty-state-icon"
      className={cn(
        'block shrink-0 select-none object-contain',
        iconConfig.className,
        className,
      )}
    />
  );
}

/** Maps a named icon string, descriptor, or custom node into a rendered graphic. */
function renderEmptyStateIcon(
  value: EmptyStateIconValue | undefined,
  size: EmptyStateSize,
  extraClassName?: string,
): ReactNode {
  if (
    value === undefined ||
    value === null ||
    typeof value === 'boolean' ||
    value === ''
  ) {
    return null;
  }

  if (typeof value === 'string') {
    return renderEmptyStateFigure(value, size, extraClassName);
  }

  if (isEmptyStateIconDescriptor(value)) {
    return renderEmptyStateFigure(
      value.name,
      size,
      cn(value.className, extraClassName),
    );
  }

  const iconConfig = ICON_SIZE_CONFIG[size];
  return (
    <div
      className={cn(
        'inline-flex items-center justify-center',
        iconConfig.customNodeClassName,
        extraClassName,
      )}
    >
      {value}
    </div>
  );
}

export interface EmptyStateProps extends Omit<ComponentProps<'div'>, 'title'> {
  /** Icon name, descriptor, or node above the title. */
  icon?: EmptyStateIconValue;
  /** Optional headline for the state. */
  title?: ReactNode;
  /** One sentence on what would appear here, or what to do about it. */
  description?: ReactNode;
  /** Primary action, such as creating the missing thing. */
  action?: ReactNode;
  /** Vertical room the state takes. @default 'section' */
  size?: EmptyStateSize;
  /** Opt-in staggered mount entrance for first-run empty states. @default false */
  animate?: boolean;
  /** Additional classes for the container. */
  className?: string;
}

/**
 * Centered placeholder for a page, section, or inline region that has nothing to show yet.
 */
function EmptyState({
  icon,
  title,
  description,
  action,
  size = 'section',
  animate = false,
  className,
  ...props
}: EmptyStateProps) {
  const iconNode = renderEmptyStateIcon(
    icon,
    size,
    animate ? ANIMATE_STAGGER_CLASSES[0] : undefined,
  );
  const hasTitle = hasRenderableNode(title);
  const hasDescription = hasRenderableNode(description);
  const hasAction = hasRenderableNode(action);

  return (
    <div
      data-slot="empty-state"
      data-size={size}
      data-animate={animate ? 'true' : undefined}
      className={cn(
        'flex flex-col items-center justify-center text-center',
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {iconNode}

      {hasTitle || hasDescription ? (
        <div
          data-slot="empty-state-content"
          className="max-w-77.5 space-y-2"
        >
          {hasTitle ? (
            <p
              data-slot="empty-state-title"
              className={cn(
                'text-body-small-medium text-text-secondary',
                animate && ANIMATE_STAGGER_CLASSES[1],
              )}
            >
              {title}
            </p>
          ) : null}
          {hasDescription ? (
            <p
              data-slot="empty-state-description"
              className={cn(
                'text-balance text-paragraph-small text-text-tertiary',
                animate && ANIMATE_STAGGER_CLASSES[2],
              )}
            >
              {description}
            </p>
          ) : null}
        </div>
      ) : null}

      {hasAction ? (
        animate ? (
          <div className={ANIMATE_STAGGER_CLASSES[3]}>{action}</div>
        ) : (
          action
        )
      ) : null}
    </div>
  );
}

export interface ErrorStateProps extends Omit<ComponentProps<'div'>, 'title'> {
  /** Retries the failed work. Omit to render the message without a button. */
  onRetry?: () => void;
  /** Label for the retry button. @default 'Try again' */
  retryLabel?: ReactNode;
  /** Headline for the failure. @default "We couldn't load this" */
  title?: ReactNode;
  /** Icon above the title. @default 'warning' */
  icon?: EmptyStateIconValue;
  /** One sentence on what failed. */
  description?: ReactNode;
  /** Vertical room the state takes. @default 'section' */
  size?: EmptyStateSize;
  /** ARIA live-region role. @default 'alert' */
  role?: AriaRole;
  /** Opt-in staggered mount entrance for first-run error states. @default false */
  animate?: boolean;
  /** Additional classes for the container. */
  className?: string;
}

/**
 * Centered failure state sharing the same layout as `EmptyState`, with an alert role and optional retry action.
 */
function ErrorState({
  onRetry,
  retryLabel = 'Try again',
  title = "We couldn't load this",
  icon = 'warning',
  description,
  size = 'section',
  role = 'alert',
  animate = false,
  className,
  ...props
}: ErrorStateProps) {
  const iconNode = renderEmptyStateIcon(
    icon,
    size,
    animate ? ANIMATE_STAGGER_CLASSES[0] : undefined,
  );
  const resolvedTitle = hasRenderableNode(title)
    ? title
    : "We couldn't load this";
  const resolvedRetryLabel = hasRenderableNode(retryLabel)
    ? retryLabel
    : 'Try again';
  const hasDescription = hasRenderableNode(description);

  return (
    <div
      role={role}
      data-slot="error-state"
      data-size={size}
      data-animate={animate ? 'true' : undefined}
      className={cn(
        'flex flex-col items-center justify-center text-center',
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    >
      {iconNode}

      <div
        data-slot="empty-state-content"
        className="max-w-77.5 space-y-2"
      >
        <p
          data-slot="empty-state-title"
          className={cn(
            'text-body-small-medium text-text-secondary',
            animate && ANIMATE_STAGGER_CLASSES[1],
          )}
        >
          {resolvedTitle}
        </p>
        {hasDescription ? (
          <p
            data-slot="empty-state-description"
            className={cn(
              'text-balance text-paragraph-small text-text-tertiary',
              animate && ANIMATE_STAGGER_CLASSES[2],
            )}
          >
            {description}
          </p>
        ) : null}
      </div>

      {onRetry ? (
        <Button
          mode="secondary"
          size="small"
          onClick={onRetry}
          className={cn(animate && ANIMATE_STAGGER_CLASSES[3])}
        >
          {resolvedRetryLabel}
        </Button>
      ) : null}
    </div>
  );
}

export { EmptyState, ErrorState };
