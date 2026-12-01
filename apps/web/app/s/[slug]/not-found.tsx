import { StatusPage } from "@/components/feedback/status-page"

export default function StorefrontNotFound() {
  return (
    <StatusPage
      variant="full"
      showChrome={false}
      code="404"
      label="Storefront not found"
      title="This storefront is unavailable"
      description="The store link may be inactive or typed incorrectly. Reopen the store from its Telegram bot."
    />
  )
}
