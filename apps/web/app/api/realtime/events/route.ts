import { proxySseRequest } from "@/lib/sse-proxy"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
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
  })
}
