import type { Ref } from 'react';
import { createCn } from 'cn/config';

export type { ClassValue } from 'cn';

export function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (typeof ref === 'function') {
    ref(value);
  } else if (ref && typeof ref === 'object') {
    (ref as { current: T | null }).current = value;
  }
}

/**
 * Merges conditional class names and resolves Tailwind utility conflicts,
 * configured with NarakUI's custom typography, gradient, and shadow tokens.
 */
export const cn = createCn({
  extend: {
    classGroups: {
      'font-size': [
        {
          text: [
            'title',
            'title-small',
            'title-small-regular',
            'title-small-medium',
            'title-mini',
            'title-mini-regular',
            'title-mini-medium',
            'body-regular',
            'body-regular-medium',
            'body-regular-spaced',
            'body-small',
            'body-small-regular',
            'body-small-medium',
            'body-small-spaced',
            'body-mini',
            'body-mini-regular',
            'body-mini-medium',
            'body-micro',
            'body-micro-regular',
            'body-micro-medium',
            'paragraph-regular',
            'paragraph-small',
            'paragraph-small-relaxed',
          ],
        },
      ],
      shadow: [
        {
          shadow: [
            'low',
            'low-hover',
            'low-focus',
            'low-borderless',
            'medium',
            'medium-hover',
            'medium-focus',
            'medium-borderless',
            'high',
            'high-borderless',
            'focus',
            'button-primary',
            'button-pos-action',
            'button-secondary',
          ],
        },
      ],
    },
  },
});
