/** Loads monorepo root `.env*` defaults and OS system CA certificates once when the Next.js Node runtime boots. */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const [{ loadRootEnv }, { ensureSystemCaCertificates }] = await Promise.all([
      import("./lib/load-root-env"),
      import("./lib/system-ca"),
    ])
    loadRootEnv()
    ensureSystemCaCertificates()
  }
}
