'use client';

import {
  isValidElement,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react';
import {
  Toaster as SonnerToaster,
  toast as sonnerToast,
  useSonner,
  type Action,
  type ExternalToast,
  type ToasterProps,
} from 'sonner';
import { Button } from '@workspace/ui/components/ui/button';
import { Spinner } from '@workspace/ui/components/ui/spinner';
import { cn } from '@workspace/ui/lib/utils';
import { HugeiconsIcon } from "@hugeicons/react";
import { AlertCircleIcon, Tick02Icon, Alert02Icon, Cancel01Icon } from "@hugeicons/core-free-icons";

export const DEFAULT_TOAST_DURATION = 3500;

export type ToastType =
  | 'success'
  | 'warning'
  | 'error'
  | 'info'
  | 'default'
  | 'progress'
  | 'loading';
export type ToastActionPlacement = 'stacked' | 'inline';
export type ToastDescriptionLineClamp = 2 | 5 | 'none';

type RenderableContent = (() => ReactNode) | ReactNode;

export interface ToastOptions
  extends Omit<ExternalToast, 'description' | 'action' | 'cancel'> {
  /** Custom identifier for the toast (auto-generated if omitted). */
  id?: string | number;
  /** Main title of the toast. */
  heading?: RenderableContent;
  /** Secondary copy below the heading. */
  description?: RenderableContent;
  /** Duration in ms before auto-dismiss (0 or Infinity persists). Ignored for progress and loading toasts. */
  duration?: number;
  /** Visual variant. */
  type?: ToastType;
  /** Legacy action button label, shown with `onAction`. */
  actionLabel?: string;
  /** Legacy action click handler; closes the toast after running. */
  onAction?: () => void;
  /** Placement when a description is present: under it (`stacked`) or beside it (`inline`). */
  actionPlacement?: ToastActionPlacement;
  /** Sonner-compatible primary action object or custom node. */
  action?: Action | ReactNode;
  /** Sonner-compatible secondary cancel action object or custom node. */
  cancel?: Action | ReactNode;
  /** Progress value (0–100) for progress toasts. Bar renders when description is set. */
  progress?: number;
  /** Custom icon. Pass `null` to hide the default type icon. */
  icon?: ReactNode;
  /** Description line clamp (`2`, `5`, or `'none'`). */
  descriptionLineClamp?: ToastDescriptionLineClamp;
  /** Masks toast text in session replay. */
  'data-dd-privacy'?: 'mask';
}

export interface ToastRecord extends ToastOptions {
  id: string | number;
  type: ToastType;
  heading: RenderableContent;
  progress: number;
}

type PromiseData<T = unknown> = Omit<ExternalToast, 'description'> & {
  loading?: RenderableContent;
  success?:
    | RenderableContent
    | ((data: T) => RenderableContent | Promise<RenderableContent>)
    | (Omit<ToastOptions, 'type'> & { message?: RenderableContent })
    | ((
        data: T,
      ) =>
        | (Omit<ToastOptions, 'type'> & { message?: RenderableContent })
        | Promise<Omit<ToastOptions, 'type'> & { message?: RenderableContent }>);
  error?:
    | RenderableContent
    | ((err: unknown) => RenderableContent | Promise<RenderableContent>)
    | (Omit<ToastOptions, 'type'> & { message?: RenderableContent })
    | ((
        err: unknown,
      ) =>
        | (Omit<ToastOptions, 'type'> & { message?: RenderableContent })
        | Promise<Omit<ToastOptions, 'type'> & { message?: RenderableContent }>);
  description?:
    | RenderableContent
    | ((value: unknown) => RenderableContent | Promise<RenderableContent>);
  finally?: () => void | Promise<void>;
};

const DEFAULT_HEADINGS: Record<ToastType, string> = {
  default: 'Notification',
  info: 'Info',
  loading: 'Loading',
  progress: 'In progress',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
};

const progressRecords = new Map<string | number, ToastRecord>();
let idCounter = 0;

function generateToastId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  idCounter += 1;
  return `toast-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

function isActionObject(value: unknown): value is Action {
  return (
    typeof value === 'object' &&
    value !== null &&
    !isValidElement(value) &&
    'label' in value &&
    'onClick' in value &&
    typeof (value as { onClick?: unknown }).onClick === 'function'
  );
}

function isLegacyOptionsObject(input: unknown): input is ToastOptions {
  return (
    typeof input === 'object' &&
    input !== null &&
    !isValidElement(input) &&
    ('heading' in input ||
      'description' in input ||
      'progress' in input ||
      'actionLabel' in input ||
      'type' in input)
  );
}

function resolveRenderable(value: RenderableContent | undefined): ReactNode {
  if (typeof value === 'function') {
    return (value as () => ReactNode)();
  }
  return value;
}

function hasText(value: RenderableContent | undefined): boolean {
  if (value === undefined || value === null || value === false) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  return true;
}

function clampProgress(value: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}

function resolveSonnerDuration(
  type: ToastType,
  duration: number | undefined,
): number {
  if (type === 'loading' || type === 'progress') return Infinity;
  if (duration === 0 || duration === Infinity) return Infinity;
  return duration ?? DEFAULT_TOAST_DURATION;
}

function buildToastRecord(
  input: RenderableContent | ToastOptions,
  options?: ToastOptions,
  forcedType?: ToastType,
): ToastRecord {
  const merged: ToastOptions = isLegacyOptionsObject(input)
    ? { ...input, ...options }
    : { ...options, heading: input };

  const type: ToastType = forcedType ?? merged.type ?? 'default';
  const id = merged.id ?? generateToastId();
  const heading = hasText(merged.heading)
    ? merged.heading!
    : type === 'progress'
      ? DEFAULT_HEADINGS.progress
      : hasText(merged.description)
        ? merged.description!
        : DEFAULT_HEADINGS[type];
  const description =
    !hasText(merged.heading) && type !== 'progress'
      ? undefined
      : merged.description;

  return {
    ...merged,
    id,
    type,
    heading,
    description,
    progress: clampProgress(merged.progress ?? 0),
  };
}

function ToastTypeIcon({
  type,
  customIcon,
}: {
  type: ToastType;
  customIcon?: ReactNode;
}) {
  if (customIcon === null) return null;
  if (customIcon !== undefined) {
    return (
      <div className="flex h-5 shrink-0 items-center justify-center [&>svg]:size-4">
        {customIcon}
      </div>
    );
  }
  if (type === 'success') {
    return (
      <div className="flex h-5 shrink-0 items-center justify-center">
        <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} aria-hidden="true" className="size-4 text-green-emphasis" />
      </div>
    );
  }
  if (type === 'warning') {
    return (
      <div className="flex h-5 shrink-0 items-center justify-center">
        <HugeiconsIcon icon={Alert02Icon} strokeWidth={2} aria-hidden="true" className="size-4 text-amber-emphasis" />
      </div>
    );
  }
  if (type === 'error') {
    return (
      <div className="flex h-5 shrink-0 items-center justify-center">
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="size-4 text-red-emphasis" />
      </div>
    );
  }
  if (type === 'info') {
    return (
      <div className="flex h-5 shrink-0 items-center justify-center">
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" className="size-4 text-blue-emphasis" />
      </div>
    );
  }
  if (type === 'loading') {
    return (
      <div className="flex h-5 shrink-0 items-center justify-center">
        <Spinner className="size-4 text-text-tertiary" />
      </div>
    );
  }
  return null;
}

function ToastBody({
  record,
  toastId,
}: {
  record: ToastRecord;
  toastId: string | number;
}) {
  const {
    type,
    heading,
    description,
    actionLabel,
    onAction,
    actionPlacement = 'stacked',
    action,
    cancel,
    progress,
    descriptionLineClamp = 2,
  } = record;

  const renderedHeading = resolveRenderable(heading);
  const renderedDescription = resolveRenderable(description);

  if (type === 'progress') {
    const pct = Math.round(progress);
    return (
      <>
        {renderedHeading ? (
          <div className="w-full truncate text-body-regular-medium text-text-primary">
            {renderedHeading}
          </div>
        ) : null}
        {renderedDescription ? (
          <div className="flex w-full flex-col gap-2">
            <div className="flex w-full items-center justify-between gap-2">
              <span className="min-w-0 flex-1 truncate text-body-small-regular text-text-secondary">
                {renderedDescription}
              </span>
              <span className="shrink-0 text-body-regular-medium text-text-primary tabular-nums">
                {pct}%
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={
                typeof renderedDescription === 'string' && renderedDescription.trim()
                  ? renderedDescription
                  : typeof renderedHeading === 'string' && renderedHeading.trim()
                    ? renderedHeading
                    : 'Progress'
              }
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-fill-quaternary"
            >
              <div
                className="h-full w-full origin-left rounded-full bg-fill-blue transition-transform duration-150 ease-out motion-reduce:transition-none"
                style={{ transform: `scaleX(${pct / 100})` }}
              />
            </div>
          </div>
        ) : null}
      </>
    );
  }

  const resolvedAction: Action | null = isActionObject(action)
    ? action
    : actionLabel && onAction
      ? { label: actionLabel, onClick: () => onAction() }
      : null;

  const customActionNode =
    action !== undefined && !isActionObject(action) ? action : null;
  const resolvedCancel = isActionObject(cancel) ? cancel : null;
  const customCancelNode =
    cancel !== undefined && !isActionObject(cancel) ? cancel : null;

  const handleActionClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!resolvedAction) return;
    resolvedAction.onClick(event);
    if (!event.defaultPrevented) {
      sonnerToast.dismiss(toastId);
    }
  };

  const handleCancelClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (!resolvedCancel) return;
    resolvedCancel.onClick(event);
    if (!event.defaultPrevented) {
      sonnerToast.dismiss(toastId);
    }
  };

  const descriptionNode = renderedDescription ? (
    <span
      className={cn(
        'w-full text-body-small-regular text-text-secondary',
        descriptionLineClamp === 2 && 'line-clamp-2',
        descriptionLineClamp === 5 && 'line-clamp-5',
      )}
    >
      {renderedDescription}
    </span>
  ) : null;

  if (resolvedAction && !renderedDescription && !resolvedCancel) {
    return (
      <div className="flex w-full items-center gap-3">
        <div className="min-w-0 flex-1 truncate text-body-regular-medium text-text-primary">
          {renderedHeading}
        </div>
        <Button
          mode="secondary"
          size="micro"
          className="shrink-0"
          onClick={handleActionClick}
        >
          {resolvedAction.label}
        </Button>
      </div>
    );
  }

  if (resolvedAction && actionPlacement === 'inline' && !resolvedCancel) {
    return (
      <div className="flex w-full items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="w-full wrap-break-word text-body-regular-medium text-text-primary">
            {renderedHeading}
          </div>
          {descriptionNode}
        </div>
        <Button
          mode="secondary"
          size="micro"
          className="shrink-0"
          onClick={handleActionClick}
        >
          {resolvedAction.label}
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="w-full wrap-break-word text-body-regular-medium text-text-primary">
        {renderedHeading}
      </div>
      {descriptionNode}
      {resolvedAction || resolvedCancel || customActionNode || customCancelNode ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {resolvedAction ? (
            <Button mode="secondary" size="micro" onClick={handleActionClick}>
              {resolvedAction.label}
            </Button>
          ) : (
            customActionNode
          )}
          {resolvedCancel ? (
            <Button mode="ghost" size="micro" onClick={handleCancelClick}>
              {resolvedCancel.label}
            </Button>
          ) : (
            customCancelNode
          )}
        </div>
      ) : null}
    </>
  );
}

function ToastCard({
  record,
  toastId,
}: {
  record: ToastRecord;
  toastId: string | number;
}) {
  const isErrorOrWarning =
    record.type === 'warning' || record.type === 'error';
  const isProgress = record.type === 'progress';
  const hasIcon =
    (record.icon !== null && record.icon !== undefined) ||
    record.type === 'success' ||
    record.type === 'warning' ||
    record.type === 'error' ||
    record.type === 'info' ||
    record.type === 'loading';
  const isSingleLine =
    hasText(record.heading) && !hasText(record.description);

  return (
    <div
      role={isErrorOrWarning ? 'alert' : 'status'}
      aria-live={isErrorOrWarning ? 'assertive' : 'polite'}
      data-slot="toast"
      data-type={record.type}
      data-dd-privacy={record['data-dd-privacy']}
      className={cn(
        'group relative flex w-full items-center rounded-xl border border-border-gray bg-bg-primary p-4 text-text-primary shadow-high select-none',
        !hasIcon && 'pl-5',
        record.className,
      )}
      style={record.style}
    >
      <div
        className={cn(
          'flex w-full gap-3',
          isSingleLine ? 'items-center' : 'items-start',
        )}
      >
        {hasIcon ? (
          <ToastTypeIcon type={record.type} customIcon={record.icon} />
        ) : null}
        <div className="flex min-w-0 grow flex-col items-start justify-center gap-0.5">
          <ToastBody record={record} toastId={toastId} />
        </div>
        {!isProgress && record.dismissible !== false ? (
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => sonnerToast.dismiss(toastId)}
            className="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-text-tertiary opacity-70 transition-[background-color,color,opacity] duration-150 ease-out hover:bg-bg-secondary hover:text-text-primary hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none group-hover:opacity-100 motion-reduce:transition-none"
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" className="size-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

function dispatchToast(record: ToastRecord): string | number {
  if (record.type === 'progress') {
    progressRecords.set(record.id, record);
  }

  return sonnerToast.custom(
    (toastId) => <ToastCard record={record} toastId={toastId} />,
    {
      id: record.id,
      toasterId: record.toasterId,
      duration: resolveSonnerDuration(record.type, record.duration),
      dismissible: record.type === 'progress' ? false : record.dismissible,
      position: record.position,
      testId: record.testId,
      invert: record.invert,
      unstyled: true,
      onDismiss: (t) => {
        progressRecords.delete(record.id);
        record.onDismiss?.(t);
      },
      onAutoClose: (t) => {
        progressRecords.delete(record.id);
        record.onAutoClose?.(t);
      },
    },
  );
}

function createTypedToast(type: ToastType) {
  return (input: RenderableContent | ToastOptions, options?: ToastOptions) =>
    dispatchToast(buildToastRecord(input, options, type));
}

function isExtendedPromiseResult(
  value: unknown,
): value is Omit<ToastOptions, 'type'> & { message?: RenderableContent } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !isValidElement(value) &&
    ('message' in value || 'heading' in value || 'description' in value)
  );
}

async function resolvePromiseOutcome<T>(
  handler:
    | RenderableContent
    | ((arg: T) => RenderableContent | Promise<RenderableContent>)
    | (Omit<ToastOptions, 'type'> & { message?: RenderableContent })
    | ((
        arg: T,
      ) =>
        | (Omit<ToastOptions, 'type'> & { message?: RenderableContent })
        | Promise<Omit<ToastOptions, 'type'> & { message?: RenderableContent }>),
  arg: T,
  base: ToastOptions,
  type: ToastType,
  fallbackDescription?: RenderableContent,
): Promise<ToastRecord> {
  const raw =
    typeof handler === 'function'
      ? await (handler as (value: T) => Promise<unknown> | unknown)(arg)
      : handler;
  if (isExtendedPromiseResult(raw)) {
    return buildToastRecord(
      raw.message ?? raw.heading ?? DEFAULT_HEADINGS[type],
      {
        ...base,
        ...raw,
        description: raw.description ?? fallbackDescription,
      },
      type,
    );
  }
  return buildToastRecord(
    raw as RenderableContent,
    { ...base, description: fallbackDescription },
    type,
  );
}

function dismissToast(toastId?: string | number): string | number {
  if (toastId === undefined) {
    progressRecords.clear();
  } else {
    progressRecords.delete(toastId);
  }
  if (typeof requestAnimationFrame === 'undefined') {
    return toastId ?? '';
  }
  return sonnerToast.dismiss(toastId);
}

function toastPromise<T>(
  promise: Promise<T> | (() => Promise<T>),
  data: PromiseData<T>,
): string & { unwrap: () => Promise<T> } {
  const id = data.id ?? generateToastId();
  const baseOptions: ToastOptions = {
    id,
    toasterId: data.toasterId,
    position: data.position,
    duration: data.duration,
    dismissible: data.dismissible,
    invert: data.invert,
    testId: data.testId,
    onDismiss: data.onDismiss,
    onAutoClose: data.onAutoClose,
  };

  if (data.loading !== undefined) {
    dispatchToast(
      buildToastRecord(data.loading, { ...baseOptions }, 'loading'),
    );
  }

  const target = typeof promise === 'function' ? promise() : promise;
  const settled = target
    .then(async (result) => {
      const desc =
        typeof data.description === 'function'
          ? await data.description(result)
          : data.description;
      if (data.success !== undefined) {
        const record = await resolvePromiseOutcome(
          data.success,
          result,
          baseOptions,
          'success',
          desc,
        );
        dispatchToast(record);
      } else {
        dismissToast(id);
      }
      return result;
    })
    .catch(async (error) => {
      const desc =
        typeof data.description === 'function'
          ? await data.description(error)
          : data.description;
      if (data.error !== undefined) {
        const record = await resolvePromiseOutcome(
          data.error,
          error,
          baseOptions,
          'error',
          desc,
        );
        dispatchToast(record);
      } else {
        dismissToast(id);
      }
      throw error;
    })
    .finally(() => {
      void data.finally?.();
    });

  return Object.assign(String(id), { unwrap: () => settled });
}

export interface ToastApi {
  (input: RenderableContent | ToastOptions, options?: ToastOptions):
    | string
    | number;
  default: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  success: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  warning: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  error: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  info: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  loading: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  progress: (
    input: RenderableContent | ToastOptions,
    options?: ToastOptions,
  ) => string | number;
  promise: typeof toastPromise;
  custom: typeof sonnerToast.custom;
  dismiss: (toastId?: string | number) => string | number;
  getToasts: typeof sonnerToast.getToasts;
  getHistory: typeof sonnerToast.getHistory;
  updateProgress: (
    toastId: string | number,
    progress: number,
    message?: string,
  ) => void;
}

/**
 * Triggers a NarakUI headless Sonner toast notification. Usable in client code without hooks or context.
 */
export const toast: ToastApi = Object.assign(
  (input: RenderableContent | ToastOptions, options?: ToastOptions) =>
    dispatchToast(buildToastRecord(input, options)),
  {
    default: createTypedToast('default'),
    success: createTypedToast('success'),
    warning: createTypedToast('warning'),
    error: createTypedToast('error'),
    info: createTypedToast('info'),
    loading: createTypedToast('loading'),
    progress: createTypedToast('progress'),
    promise: toastPromise,
    custom: sonnerToast.custom,
    dismiss: dismissToast,
    getToasts: sonnerToast.getToasts,
    getHistory: sonnerToast.getHistory,
    updateProgress: (
      toastId: string | number,
      progress: number,
      message?: string,
    ) => {
      const existing = progressRecords.get(toastId);
      const nextRecord: ToastRecord = existing
        ? {
            ...existing,
            progress: clampProgress(progress),
            description: message ?? existing.description,
          }
        : buildToastRecord(
            {
              id: toastId,
              progress,
              description: message,
            },
            undefined,
            'progress',
          );
      dispatchToast(nextRecord);
    },
  },
);

/** Alias of `toast` for callers expecting `showToast`. */
export const showToast = toast;

/** Returns the NarakUI toast API. */
export function useToast(): ToastApi {
  return toast;
}

/**
 * Mounts Sonner's toast viewport once at the application root with NarakUI tokens and mobile clearance.
 */
export function Toaster({
  position = 'bottom-right',
  visibleToasts = 3,
  gap = 10,
  offset = '24px',
  mobileOffset = { bottom: '76px', left: '16px', right: '16px' },
  className,
  toastOptions,
  ...props
}: ComponentProps<typeof SonnerToaster>) {
  return (
    <SonnerToaster
      position={position}
      visibleToasts={visibleToasts}
      gap={gap}
      offset={offset}
      mobileOffset={mobileOffset}
      className={cn('font-sans', className)}
      toastOptions={{
        duration: DEFAULT_TOAST_DURATION,
        ...toastOptions,
        unstyled: true,
        classNames: {
          ...toastOptions?.classNames,
          toast: cn('w-full', toastOptions?.classNames?.toast),
        },
      }}
      {...props}
    />
  );
}

/** Alias of `Toaster` kept for backwards compatibility. */
export const ToastRenderer = Toaster;

/** Convenience provider wrapper that mounts `<Toaster />` alongside its children. */
export function ToastProvider({ children }: { children?: ReactNode }) {
  return (
    <>
      {children}
      <Toaster />
    </>
  );
}

export { useSonner };
export type { Action, ExternalToast, ToasterProps };
