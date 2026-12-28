"use client";

import { useDirection } from "@workspace/ui/components/foundations/direction/direction";
import type {
  ComponentType,
  HTMLAttributes,
  ReactNode,
  Ref,
} from "react";
import {
  Children,
  createContext,
  isValidElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import {
  RiCheckboxCircleFill,
  RiErrorWarningFill,
  RiInformationFill,
  RiNotification3Fill,
} from "@remixicon/react";
import { AnimatePresence, motion, useIsPresent, useReducedMotion } from "motion/react";
import { Avatar, type AvatarProps } from "@workspace/ui/components/base/avatar/avatar";
import { Button, type ButtonProps } from "@workspace/ui/components/base/buttons/button";
import { CloseButton } from "@workspace/ui/components/base/buttons/close-button";
import { cx, sortCx } from "@workspace/ui/utils/cx";

export type NotificationStatus = "neutral" | "information" | "success" | "error";

export type NotificationPosition =
  | "top-start"
  | "top-end"
  | "bottom-start"
  | "bottom-end"
  | "top-left"
  | "top-center"
  | "top-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export type NotificationAvatar = Omit<AvatarProps, "size"> & {
  presence?: "online" | "busy" | "offline";
};

export type NotificationAction = {
  label: ReactNode;
  onClick?: () => void;
  variant?: ButtonProps["variant"];
};

export interface NotificationProps
  extends Omit<
    HTMLAttributes<HTMLDivElement>,
    | "title"
    | "onDrag"
    | "onDragStart"
    | "onDragEnd"
    | "onAnimationStart"
    | "onAnimationEnd"
  > {
  title: ReactNode;
  description?: ReactNode;
  timestamp?: ReactNode;
  status?: NotificationStatus;
  /** Custom leading icon. Defaults to the icon associated with `status`. */
  icon?: IconComponent;
  /** Avatar leading visual. When set, it takes precedence over `icon`. */
  avatar?: NotificationAvatar;
  /** Optional small BoardUI action buttons rendered below the message. */
  actions?: NotificationAction[];
  dismissible?: boolean;
  closeLabel?: string;
  /** Called after the dismiss animation completes. */
  onDismiss?: () => void;
  /**
   * Automatically dismiss after this many milliseconds. A 3px blue countdown
   * bar is rendered along the full bottom edge for the same duration.
   */
  autoDismissDuration?: number;
  /**
   * Hold the auto-dismiss countdown and its bar, e.g. while the pointer or
   * focus is in a toast stack. The countdown resumes where it stopped.
   */
  paused?: boolean;
  /** Dismiss from outside: plays the exit animation, then calls `onDismiss`. */
  dismissed?: boolean;
  /** Optional entrance delay in seconds. */
  introDelay?: number;
  ref?: Ref<HTMLDivElement>;
}

export interface NotificationViewportProps
  extends Omit<
    HTMLAttributes<HTMLDivElement>,
    | "children"
    | "onDrag"
    | "onDragStart"
    | "onDragEnd"
    | "onAnimationStart"
    | "onAnimationEnd"
  > {
  children?: ReactNode;
  /** Edge or corner where the notification stack is anchored. */
  position?: NotificationPosition;
  /** @deprecated Use `position` instead. */
  placement?: Extract<NotificationPosition, "bottom-left" | "bottom-right">;
}

const STATUS_ICON: Record<NotificationStatus, IconComponent> = {
  neutral: RiNotification3Fill,
  information: RiInformationFill,
  success: RiCheckboxCircleFill,
  error: RiErrorWarningFill,
};

const styles = sortCx({
  card: [
    "relative flex w-full items-start gap-3 overflow-hidden p-4 pe-11",
    "rounded-2xl border border-border-button-default",
    "bg-background-primary-default shadow-dropdown",
  ].join(" "),
  visual: "relative flex size-10 shrink-0 items-center justify-center rounded-full",
  icon: "size-5",
  content: "flex min-w-0 flex-1 flex-col gap-1",
  header: "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5",
  title: "text-body-medium text-text-primary",
  timestamp: "text-body-regular text-text-tertiary",
  description: "text-body-regular text-text-secondary",
  actions: "mt-1.5 flex flex-wrap items-center gap-2",
  close: "absolute top-3 end-3",
  status: {
    neutral: "bg-background-tertiary-default text-text-secondary",
    information:
      "bg-notification-information-background text-notification-information-foreground",
    success:
      "bg-notification-success-background text-notification-success-foreground",
    error:
      "bg-notification-error-background text-notification-error-foreground",
  },
  presence: {
    online: "bg-lime-500",
    busy: "bg-rose-500",
    offline: "bg-background-quaternary-hover",
  },
});

const VIEWPORT_POSITION = {
  "top-start": "top-3 start-3 items-start sm:top-6 sm:start-6",
  "top-end": "top-3 end-3 items-end sm:top-6 sm:end-6",
  "bottom-start": "bottom-3 start-3 items-start sm:bottom-6 sm:start-6",
  "bottom-end": "end-3 bottom-3 items-end sm:end-6 sm:bottom-6",
  "top-left": "top-3 left-3 items-start sm:top-6 sm:left-6",
  "top-center": "top-3 left-1/2 -translate-x-1/2 items-center sm:top-6",
  "top-right": "top-3 right-3 items-end sm:top-6 sm:right-6",
  "bottom-left": "bottom-3 left-3 items-start sm:bottom-6 sm:left-6",
  "bottom-center":
    "bottom-3 left-1/2 -translate-x-1/2 items-center sm:bottom-6",
  "bottom-right": "right-3 bottom-3 items-end sm:right-6 sm:bottom-6",
} satisfies Record<NotificationPosition, string>;

const NOTIFICATION_EASE = [0.23, 1, 0.32, 1] as const;

const NotificationSlotContext = createContext<{ notifyDismiss: () => void } | null>(null);

const subscribeToHydration = () => () => {};

function NotificationAvatarVisual({
  presence,
  className,
  ...avatar
}: NotificationAvatar) {
  return (
    <span className="relative shrink-0">
      <Avatar
        {...avatar}
        size="lg"
        className={cx("size-10", className)}
      />
      {presence ? (
        <span
          aria-hidden
          className={cx(
            "absolute end-0 bottom-0 size-3 rounded-full border-2 border-background-primary-default",
            styles.presence[presence],
          )}
        />
      ) : null}
    </span>
  );
}

export function Notification({
  title,
  description,
  timestamp,
  status = "neutral",
  icon,
  avatar,
  actions,
  dismissible = true,
  closeLabel = "Dismiss notification",
  onDismiss,
  autoDismissDuration,
  paused = false,
  dismissed: dismissedProp = false,
  introDelay,
  className,
  ref,
  role,
  ...props
}: NotificationProps) {
  const slot = useContext(NotificationSlotContext);
  const reducedMotion = Boolean(useReducedMotion());
  const [dismissedState, setDismissed] = useState(false);
  const dismissed = dismissedProp || dismissedState;
  const Icon = icon ?? STATUS_ICON[status];
  // A title with nothing under it sits level with the icon, and so does the close button.
  const titleOnly = !description && !actions?.length;
  const hasIntro = introDelay !== undefined;
  const introDelayMs = reducedMotion ? 0 : (introDelay ?? 0) * 1000;
  const timed = Boolean(autoDismissDuration && autoDismissDuration > 0);

  const requestDismiss = useCallback(() => {
    setDismissed(true);
    slot?.notifyDismiss();
  }, [slot]);

  // The countdown bar runs as one native Web Animation so `paused` can hold
  // and resume it in step with the timer below. (Motion's standalone
  // animate() on this child cancelled the card's own enter animation.)
  const barRef = useRef<HTMLSpanElement>(null);
  const bar = useRef<Animation | null>(null);
  const remaining = useRef((autoDismissDuration ?? 0) + introDelayMs);

  useEffect(() => {
    const element = barRef.current;
    if (!timed || !element) return;
    bar.current = element.animate(
      [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }],
      { duration: autoDismissDuration, delay: introDelayMs, easing: "linear", fill: "forwards" },
    );
    return () => bar.current?.cancel();
  }, [timed, autoDismissDuration, introDelayMs]);

  useEffect(() => {
    if (!timed || dismissed) return;
    if (paused) {
      bar.current?.pause();
      return;
    }
    bar.current?.play();
    const startedAt = performance.now();
    const timer = window.setTimeout(requestDismiss, remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (performance.now() - startedAt));
    };
  }, [timed, paused, dismissed, requestDismiss]);

  const cardBody = (
    <>
      {avatar ? (
        <NotificationAvatarVisual {...avatar} />
      ) : (
        <span className={cx(styles.visual, styles.status[status])}>
          <Icon className={styles.icon} aria-hidden />
        </span>
      )}

      <div className={cx(styles.content, titleOnly && "self-center")}>
        <div className={styles.header}>
          <p className={styles.title}>{title}</p>
          {timestamp ? <span className={styles.timestamp}>{timestamp}</span> : null}
        </div>
        {description ? <p className={styles.description}>{description}</p> : null}

        {actions?.length ? (
          <div className={styles.actions}>
            {actions.map((action, index) => (
              <Button
                key={index}
                size="small"
                variant={action.variant ?? (index === 0 ? "secondary" : "primary")}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      {dismissible ? (
        <CloseButton
          size="xs"
          aria-label={closeLabel}
          onClick={requestDismiss}
          className={cx(styles.close, titleOnly && "top-1/2 -translate-y-1/2")}
        />
      ) : null}

      {timed ? (
        <span
          ref={barRef}
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[3px] origin-left rtl:origin-right bg-accent-600"
        />
      ) : null}
    </>
  );

  // Inside NotificationViewport, the viewport's popLayout slot owns enter/exit
  // so dismissed cards leave layout immediately and siblings close the gap in sync.
  if (slot) {
    return (
      <div
        ref={ref}
        role={role ?? (status === "error" ? "alert" : "status")}
        className={cx(styles.card, className)}
        {...props}
      >
        {cardBody}
      </div>
    );
  }

  return (
    <AnimatePresence onExitComplete={onDismiss}>
      {!dismissed ? (
        <motion.div
          ref={ref}
          role={role ?? (status === "error" ? "alert" : "status")}
          initial={
            hasIntro
              ? reducedMotion
                ? { opacity: 0 }
                : { opacity: 0, y: 10, scale: 0.97, filter: "blur(3px)" }
              : false
          }
          animate={
            hasIntro
              ? {
                  opacity: 1,
                  y: 0,
                  scale: 1,
                  filter: "blur(0px)",
                  transition: {
                    duration: reducedMotion ? 0.14 : 0.22,
                    delay: reducedMotion ? 0 : introDelay,
                    ease: NOTIFICATION_EASE,
                  },
                }
              : undefined
          }
          exit={
            reducedMotion
              ? { opacity: 0, transition: { duration: 0.12, ease: NOTIFICATION_EASE } }
              : {
                  opacity: 0,
                  y: 6,
                  scale: 0.97,
                  filter: "blur(2px)",
                  transition: { duration: 0.15, ease: NOTIFICATION_EASE },
                }
          }
          className={cx(styles.card, className)}
          {...props}
        >
          {cardBody}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

function ViewportSlot({
  slotKey,
  introDelay,
  onDismiss,
  onRequestDismiss,
  ref,
  children,
}: {
  slotKey: string | number;
  introDelay?: number;
  onDismiss?: () => void;
  onRequestDismiss: (key: string | number) => void;
  ref?: Ref<HTMLDivElement>;
  children: ReactNode;
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const isPresent = useIsPresent();
  const wasExitingRef = useRef(false);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!isPresent) wasExitingRef.current = true;
  }, [isPresent]);

  useEffect(() => {
    return () => {
      if (wasExitingRef.current) {
        onDismissRef.current?.();
      }
    };
  }, [slotKey]);

  const hasIntro = introDelay !== undefined;
  const notifyDismiss = useCallback(() => {
    onRequestDismiss(slotKey);
  }, [onRequestDismiss, slotKey]);

  return (
    <motion.div
      ref={ref}
      layout={!reducedMotion}
      initial={
        hasIntro
          ? reducedMotion
            ? { opacity: 0 }
            : { opacity: 0, y: 10, scale: 0.97, filter: "blur(3px)" }
          : false
      }
      animate={{
        opacity: 1,
        y: 0,
        scale: 1,
        filter: "blur(0px)",
        transition: {
          duration: reducedMotion ? 0.14 : 0.22,
          delay: reducedMotion ? 0 : (introDelay ?? 0),
          ease: NOTIFICATION_EASE,
        },
      }}
      exit={
        reducedMotion
          ? { opacity: 0, transition: { duration: 0.12, ease: NOTIFICATION_EASE } }
          : {
              opacity: 0,
              y: 6,
              scale: 0.97,
              filter: "blur(2px)",
              transition: { duration: 0.15, ease: NOTIFICATION_EASE },
            }
      }
      transition={{
        layout: reducedMotion
          ? { duration: 0 }
          : {
              type: "spring",
              stiffness: 520,
              damping: 42,
              mass: 0.7,
            },
      }}
      inert={!isPresent}
      className={cx("w-full", isPresent ? "pointer-events-auto" : "pointer-events-none")}
    >
      <NotificationSlotContext.Provider value={{ notifyDismiss }}>
        {children}
      </NotificationSlotContext.Provider>
    </motion.div>
  );
}

/**
 * Viewport-level notification region. Anchor the stack to any corner or
 * horizontal center with `position`; children with stable keys move smoothly
 * as notifications enter and leave.
 */
export function NotificationViewport({
  children,
  position,
  placement,
  className,
  "aria-label": ariaLabel = "Notifications",
  ...props
}: NotificationViewportProps) {
  const direction = useDirection();
  const resolvedPosition = position ?? placement ?? "bottom-end";
  const [dismissedKeys, setDismissedKeys] = useState<Set<string | number>>(() => new Set());
  const mounted = useSyncExternalStore(
    subscribeToHydration,
    () => true,
    () => false,
  );

  const requestDismiss = useCallback((key: string | number) => {
    setDismissedKeys((current) => {
      if (current.has(key)) return current;
      const next = new Set(current);
      next.add(key);
      return next;
    });
  }, []);

  const childEntries = Children.toArray(children).map((child, index) => ({
    slotKey: isValidElement(child) && child.key !== null ? child.key : index,
    child,
  }));
  const presentKeys = new Set(childEntries.map((entry) => entry.slotKey));

  // Prune dismissed keys only after the parent actually removes those children
  // so uncontrolled children never bounce back after their exit finishes.
  if ([...dismissedKeys].some((key) => !presentKeys.has(key))) {
    setDismissedKeys((current) => new Set([...current].filter((key) => presentKeys.has(key))));
  }

  if (!mounted || typeof document === "undefined") return null;

  const activeItems = childEntries.flatMap(({ slotKey, child }) => {
    const childProps = isValidElement<{
      dismissed?: boolean;
      introDelay?: number;
      onDismiss?: () => void;
    }>(child)
      ? child.props
      : null;
    if (childProps?.dismissed || dismissedKeys.has(slotKey)) return [];
    return [
      {
        slotKey,
        child,
        introDelay: childProps?.introDelay,
        onDismiss: childProps?.onDismiss,
      },
    ];
  });

  return createPortal(
    <motion.div
      layoutRoot
      dir={direction}
      aria-label={ariaLabel}
      className={cx(
        "pointer-events-none fixed z-100 flex w-[min(400px,calc(100vw-24px))] flex-col gap-3",
        VIEWPORT_POSITION[resolvedPosition],
        className,
      )}
      {...props}
    >
      <AnimatePresence initial={false} mode="popLayout">
        {activeItems.map(({ slotKey, child, introDelay, onDismiss }) => (
          <ViewportSlot
            key={slotKey}
            slotKey={slotKey}
            introDelay={introDelay}
            onDismiss={onDismiss}
            onRequestDismiss={requestDismiss}
          >
            {child}
          </ViewportSlot>
        ))}
      </AnimatePresence>
    </motion.div>,
    document.body,
  );
}
