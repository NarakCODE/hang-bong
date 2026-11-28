export class RedirectSignal extends Error {
  readonly url: string

  constructor(url: string) {
    super(`NEXT_REDIRECT:${url}`)
    this.url = url
  }
}

export function redirect(url: string): never {
  throw new RedirectSignal(url)
}

export function useRouter() {
  return {
    push: () => {},
    replace: () => {},
    refresh: () => {},
    back: () => {},
    forward: () => {},
    prefetch: async () => {},
  }
}

export function usePathname() {
  return "/"
}

export function useSearchParams() {
  return new URLSearchParams()
}
