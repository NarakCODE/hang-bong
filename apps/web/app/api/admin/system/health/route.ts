import { NextResponse } from "next/server"

import { runAdminSystemHealthProbe } from "@/lib/api/system-health-server"

export const dynamic = "force-dynamic"

const PRIVATE_NO_STORE_HEADERS = {
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
} as const

export async function GET() {
  const result = await runAdminSystemHealthProbe()
  return NextResponse.json(result.body, {
    status: result.status,
    headers: PRIVATE_NO_STORE_HEADERS,
  })
}
