import { shouldStartNavigationProgress } from "@/components/navigation-progress-bar"

export type NavigationGuardHandler = (
  href: string,
  proceed: () => void
) => boolean

let activeGuard: NavigationGuardHandler | null = null

export function registerNavigationGuard(
  handler: NavigationGuardHandler
): () => void {
  activeGuard = handler
  return () => {
    if (activeGuard === handler) {
      activeGuard = null
    }
  }
}

export function requestGuardedNavigation(
  href: string,
  proceed: () => void,
  currentUrl?: string
): boolean {
  const resolvedCurrentUrl =
    currentUrl ?? (typeof window !== "undefined" ? window.location.href : null)
  if (
    resolvedCurrentUrl &&
    !shouldStartNavigationProgress(resolvedCurrentUrl, href)
  ) {
    proceed()
    return true
  }
  if (activeGuard && activeGuard(href, proceed)) {
    return false
  }
  proceed()
  return true
}

export function getInterceptableAnchorHref(
  event: Pick<
    MouseEvent,
    "defaultPrevented" | "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "target"
  >,
  currentUrl: string
): string | null {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return null
  }
  const target = event.target as Element | null
  const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null
  if (!anchor) return null
  if (
    anchor.target === "_blank" ||
    anchor.hasAttribute("download") ||
    anchor.getAttribute("aria-disabled") === "true"
  ) {
    return null
  }
  const href = anchor.getAttribute("href")
  if (!href) return null
  return shouldStartNavigationProgress(currentUrl, href) ? href : null
}
