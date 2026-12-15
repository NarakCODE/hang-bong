import { Spinner } from "@workspace/ui/components/ui/spinner"

export default function RootLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-svh w-full flex-col bg-bg-base"
    >
      <div className="h-0.5 w-full bg-brand-cobalt/30" />
      <div className="flex flex-1 items-center justify-center p-6">
        <Spinner aria-hidden="true" className="size-5 text-text-secondary" />
        <span className="sr-only">Loading page</span>
      </div>
    </div>
  )
}
