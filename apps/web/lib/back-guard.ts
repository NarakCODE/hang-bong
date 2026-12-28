/** Returns true to stay on the page. */
type BackGuard = () => boolean

let activeGuard: BackGuard | null = null

/**
 * Browsers call `popstate` listeners in the order they were added, so this
 * one has to be added before the App Router's. `instrumentation-client.ts`
 * runs early enough; an effect does not.
 */
export function installBackGuard(target: EventTarget): void {
  target.addEventListener("popstate", (event) => {
    if (activeGuard?.()) event.stopImmediatePropagation()
  })
}

export function registerBackGuard(guard: BackGuard): () => void {
  activeGuard = guard
  return () => {
    if (activeGuard === guard) activeGuard = null
  }
}
