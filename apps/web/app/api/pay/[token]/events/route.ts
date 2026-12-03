import { NextResponse } from "next/server"
import { z } from "zod"

import { proxySseRequest } from "@/lib/sse-proxy"

export const dynamic = "force-dynamic"

const tokenSchema = z.string().trim().min(8).max(128)

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params
  const parsed = tokenSchema.safeParse(token)
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payment token" },
      { status: 400, headers: { "cache-control": "no-store" } }
    )
  }

  return proxySseRequest({
    request,
    upstreamPath: `/api/v1/pay/${encodeURIComponent(parsed.data)}/events`,
    requireAuth: false,
  })
}
