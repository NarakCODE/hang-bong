import { proxySseRequest } from "@/lib/sse-proxy"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const url = new URL(request.url)
  const inboxStoreId = url.searchParams.get("inboxStoreId")

  return proxySseRequest({
    request,
    upstreamPath: "/api/v1/realtime/events",
    forwardQueryParams: [
      "storeId",
      "inboxStoreId",
      "impersonationSessionId",
      "afterSeq",
      "afterInboxSeq",
      "lastEventId",
    ],
    mockEvent: inboxStoreId
      ? {
          event: "inbox.connected",
          data: {
            type: "inbox.connected",
            storeId: inboxStoreId,
            unreadTotal: 0,
            latestSeq: 0,
            serverTime: new Date().toISOString(),
          },
        }
      : {
          event: "auth.ok",
          data: {
            type: "auth.ok",
            latestSeq: 0,
            unreadCount: 0,
            serverTime: new Date().toISOString(),
          },
        },
  })
}
