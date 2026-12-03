import { NextResponse } from "next/server"
import { z } from "zod"

import { proxySseRequest } from "@/lib/sse-proxy"

export const dynamic = "force-dynamic"

export async function GET(
  request: Request,
  context: { params: Promise<{ storeId: string }> }
) {
  const { storeId } = await context.params
  if (!z.uuid().safeParse(storeId).success) {
    return NextResponse.json(
      { error: "Invalid store identifier" },
      { status: 400, headers: { "cache-control": "no-store" } }
    )
  }

  return proxySseRequest({
    request,
    upstreamPath: `/api/v1/stores/${encodeURIComponent(storeId)}/inbox/events`,
    forwardQueryParams: ["afterSeq", "lastEventId", "impersonationSessionId"],
    mockEvent: {
      event: "inbox.connected",
      data: {
        type: "inbox.connected",
        storeId,
        unreadTotal: 0,
        latestSeq: 0,
        serverTime: new Date().toISOString(),
      },
    },
  })
}
