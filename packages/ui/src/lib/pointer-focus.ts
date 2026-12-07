import type {
  FocusEvent,
  FocusEventHandler,
  KeyboardEvent,
  KeyboardEventHandler,
  PointerEvent,
  PointerEventHandler,
} from 'react';

const POINTER_FOCUS_ATTR = 'data-pointer-focus';

const KEYBOARD_NAV_KEYS = new Set([
  'Tab',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Enter',
  ' ',
]);

// Tracks elements whose imminent focus comes from pointer interaction so Radix's
// programmatic focus() inside onMouseDown does not trigger :focus-visible rings.
const pendingPointerFocus = new WeakSet<EventTarget>();

export interface PointerFocusHandlers<T extends HTMLElement> {
  onPointerDown?: PointerEventHandler<T>;
  onKeyDown?: KeyboardEventHandler<T>;
  onFocus?: FocusEventHandler<T>;
  onBlur?: FocusEventHandler<T>;
}

/** Composes pointer-focus tracking handlers that suppress post-click rings while preserving keyboard focus rings. */
export function composePointerFocusProps<T extends HTMLElement>(
  handlers: PointerFocusHandlers<T>,
) {
  return {
    onPointerDown(event: PointerEvent<T>) {
      pendingPointerFocus.add(event.currentTarget);
      event.currentTarget.setAttribute(POINTER_FOCUS_ATTR, '');
      handlers.onPointerDown?.(event);
    },
    onKeyDown(event: KeyboardEvent<T>) {
      if (KEYBOARD_NAV_KEYS.has(event.key)) {
        pendingPointerFocus.delete(event.currentTarget);
        event.currentTarget.removeAttribute(POINTER_FOCUS_ATTR);
      }
      handlers.onKeyDown?.(event);
    },
    onFocus(event: FocusEvent<T>) {
      if (pendingPointerFocus.has(event.currentTarget)) {
        pendingPointerFocus.delete(event.currentTarget);
        event.currentTarget.setAttribute(POINTER_FOCUS_ATTR, '');
      } else {
        event.currentTarget.removeAttribute(POINTER_FOCUS_ATTR);
      }
      handlers.onFocus?.(event);
    },
    onBlur(event: FocusEvent<T>) {
      pendingPointerFocus.delete(event.currentTarget);
      event.currentTarget.removeAttribute(POINTER_FOCUS_ATTR);
      handlers.onBlur?.(event);
    },
  };
}
