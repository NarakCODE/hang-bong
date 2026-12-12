'use client';

import { useState, type ComponentProps, type ReactNode } from 'react';
import { Skeleton } from '@workspace/ui/components/ui/skeleton';
import { cn } from '@workspace/ui/lib/utils';
import { HugeiconsIcon } from "@hugeicons/react";
import { UserIcon } from "@hugeicons/core-free-icons";

export type AvatarSrc = string | { src: string };
export type AvatarImageRole = 'presentation' | 'none';
export type AvatarTextSize = 'small' | 'large';

const DICEBEAR_AVATAR_BASE = 'https://api.dicebear.com/11.x/jonna-kids/svg';

/** Builds a seeded DiceBear avatar URL when no user image is available. */
function getDicebearFallbackUrl(seed: string): string {
  const normalized = seed.trim() || 'Felix';
  return `${DICEBEAR_AVATAR_BASE}?seed=${encodeURIComponent(normalized)}`;
}

export interface AvatarProps extends Omit<ComponentProps<'div'>, 'children'> {
  /** URL or static-import object of the image to display. */
  src?: AvatarSrc;
  /** Accessible label for the avatar, and seed for the DiceBear fallback URL. */
  fallbackText: string;
  /** Deprecated: kept for caller compatibility; DiceBear seeded URL is used instead of initials. */
  showInitials?: boolean;
  /** Custom node rendered when the image is missing or fails to load. */
  fallback?: ReactNode;
  /** Alt text for the avatar image. */
  imageAlt?: string;
  /** ARIA role applied to the avatar image. */
  imageRole?: AvatarImageRole;
  /** Size of the avatar in pixels. */
  size?: number;
  /** Show loading skeleton state. */
  isLoading?: boolean;
  /** Deprecated: kept for caller compatibility; DiceBear seeded URL is used instead of text initials. */
  textSize?: AvatarTextSize;
  /** Load the image eagerly with high fetch priority. */
  imagePriority?: boolean;
}

/** Displays a user or entity image, loading skeleton, custom fallback, or seeded DiceBear avatar fallback. */
function Avatar({
  className,
  style,
  src,
  fallbackText,
  showInitials,
  fallback,
  imageAlt = 'Avatar',
  imageRole,
  size = 40,
  isLoading = false,
  textSize,
  imagePriority = false,
  ...props
}: AvatarProps) {
  void showInitials;
  void textSize;

  const [failedSrcs, setFailedSrcs] = useState<Record<string, true>>({});
  const rawSrc = typeof src === 'string' ? src : src?.src;
  const primarySrc = rawSrc && rawSrc.trim().length > 0 ? rawSrc.trim() : undefined;
  const primaryActive = Boolean(primarySrc && !failedSrcs[primarySrc]);

  const dicebearSrc = getDicebearFallbackUrl(fallbackText);
  const displaySrc = primaryActive
    ? primarySrc
    : fallback === undefined && !failedSrcs[dicebearSrc]
      ? dicebearSrc
      : undefined;

  const showImage = !isLoading && Boolean(displaySrc);
  const hasSemanticImg = showImage && imageRole !== 'presentation' && imageRole !== 'none';

  return (
    <div
      data-slot="avatar"
      role={hasSemanticImg ? undefined : 'img'}
      aria-label={hasSemanticImg ? undefined : fallbackText}
      aria-busy={isLoading || undefined}
      style={{ width: size, height: size, ...style }}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md select-none after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:ring-1 after:ring-inset after:ring-black/10 dark:after:ring-white/10',
        className,
      )}
      {...props}
    >
      {isLoading ? (
        <Skeleton className="size-full rounded-[inherit]" />
      ) : showImage && displaySrc ? (
        <img
          data-slot="avatar-image"
          src={displaySrc}
          alt={imageAlt}
          role={imageRole}
          width={size}
          height={size}
          loading={imagePriority ? 'eager' : 'lazy'}
          fetchPriority={imagePriority ? 'high' : 'auto'}
          decoding="async"
          onError={() =>
            setFailedSrcs((prev) =>
              prev[displaySrc] ? prev : { ...prev, [displaySrc]: true },
            )
          }
          className="size-full object-cover"
        />
      ) : (
        <div
          data-slot="avatar-fallback"
          className="flex size-full items-center justify-center bg-bg-tertiary text-text-secondary"
        >
          {fallback ?? (
            <HugeiconsIcon
              icon={UserIcon}
              strokeWidth={2}
              aria-hidden="true"
              className="size-[60%] text-text-secondary"
            />
          )}
        </div>
      )}
    </div>
  );
}

export interface UserAvatarProps extends Omit<ComponentProps<'div'>, 'children'> {
  /** Accessible label and fallback text. */
  alt: string;
  /** URL or static-import object of the profile image. */
  src?: AvatarSrc;
  /** Size of the avatar in pixels. */
  size?: number;
}

/** Round person avatar defaulting to 20px with a user icon fallback when no image is present. */
function UserAvatar({ alt, src, size = 20, className, ...props }: UserAvatarProps) {
  return (
    <Avatar
      src={src}
      fallbackText={alt}
      imageAlt={alt}
      size={size}
      className={cn('rounded-full', className)}
      fallback={<HugeiconsIcon icon={UserIcon} strokeWidth={2} aria-hidden="true" className="size-[60%] text-text-secondary" />}
      {...props}
    />
  );
}

export { Avatar, UserAvatar };
