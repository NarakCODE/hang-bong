import type { ComponentProps } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@workspace/ui/lib/utils';

export type CardBackground = 'primary' | 'secondary' | 'tertiary' | 'quaternary';
export type CardPadding = 'none' | 'sm' | 'md';

const cardVariants = cva(
  'group/card relative isolate overflow-hidden rounded-xl shadow-medium text-text-primary',
  {
    variants: {
      background: {
        primary: 'bg-bg-primary',
        secondary: 'bg-bg-secondary',
        tertiary: 'bg-bg-tertiary',
        quaternary: 'bg-bg-quaternary',
      },
      padding: {
        none: 'p-0',
        sm: 'p-4',
        md: 'p-6',
      },
      interactive: {
        false: '',
        true: 'cursor-pointer transition-[transform,background-color] duration-150 ease-out active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-base motion-reduce:transition-[background-color,opacity] motion-reduce:active:scale-100',
      },
    },
    defaultVariants: {
      background: 'primary',
      padding: 'none',
      interactive: false,
    },
  },
);

export interface CardProps
  extends ComponentProps<'div'>,
    VariantProps<typeof cardVariants> {
  /** Surface background tier. @default 'primary' */
  background?: CardBackground;
  /** Internal card padding preset. @default 'none' */
  padding?: CardPadding;
  /** Enables subtle physical press feedback. @default false */
  interactive?: boolean;
}

/** Matte NarakUI surface container. */
function Card({
  className,
  background = 'primary',
  padding = 'none',
  interactive = false,
  children,
  ...props
}: CardProps) {
  const resolvedBackground: CardBackground = background ?? 'primary';
  const resolvedPadding: CardPadding = padding ?? 'none';
  const resolvedInteractive = Boolean(interactive);

  return (
    <div
      data-slot="card"
      data-background={resolvedBackground}
      data-padding={resolvedPadding}
      data-interactive={resolvedInteractive || undefined}
      className={cn(
        cardVariants({
          background: resolvedBackground,
          padding: resolvedPadding,
          interactive: resolvedInteractive,
        }),
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

/** Header region of a Card with optional trailing action alignment. */
function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        'group/card-header @container/card-header grid auto-rows-min items-start gap-1 group-data-[padding=none]/card:px-6 group-data-[padding=none]/card:pt-6 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-6',
        className,
      )}
      {...props}
    />
  );
}

/** Primary heading slot for a Card. */
function CardTitle({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-title"
      className={cn('text-body-regular-semibold text-text-primary', className)}
      {...props}
    />
  );
}

/** Secondary description slot for a Card. */
function CardDescription({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-description"
      className={cn('text-body-small-regular text-text-secondary', className)}
      {...props}
    />
  );
}

/** Action slot aligned to the top-right corner of CardHeader. */
function CardAction({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-action"
      className={cn('col-start-2 row-span-2 row-start-1 self-start justify-self-end', className)}
      {...props}
    />
  );
}

/** Main body wrapper for structured Card sections. */
function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-content"
      className={cn(
        'flex flex-col gap-3 group-data-[padding=none]/card:px-6 group-data-[padding=none]/card:py-4 group-data-[padding=none]/card:first:pt-6 group-data-[padding=none]/card:last:pb-6',
        className,
      )}
      {...props}
    />
  );
}

/** Bottom footer bar for Card actions or metadata. */
function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        'flex items-center group-data-[padding=none]/card:px-6 group-data-[padding=none]/card:pb-6 [.border-t]:pt-6',
        className,
      )}
      {...props}
    />
  );
}

export {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  cardVariants,
};
