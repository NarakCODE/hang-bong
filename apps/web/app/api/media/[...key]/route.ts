import { apiBaseUrl } from "@/lib/auth/dal"

const SAFE_SEGMENT = /^[A-Za-z0-9._-]+$/

function sanitizeSegments(segments: string[] | undefined): string[] | null {
  if (!segments || segments.length < 2 || segments.length > 8) return null
  if (segments[0] !== "stores" && segments[0] !== "users") return null
  for (const segment of segments) {
    if (
      !segment ||
      segment === "." ||
      segment === ".." ||
      segment.toLowerCase() === "private" ||
      !SAFE_SEGMENT.test(segment)
    ) {
      return null
    }
  }
  return segments
}

async function fetchMediaFromBase(
  baseUrl: string,
  encodedPath: string
): Promise<Response | null> {
  try {
    const response = await fetch(`${baseUrl}/media/${encodedPath}`, {
      headers: {
        accept: "image/webp,image/png,image/jpeg,image/*,*/*;q=0.8",
        "ngrok-skip-browser-warning": "1",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      void response.body?.cancel()
      return null
    }
    const contentType = response.headers.get("content-type") ?? ""
    if (!contentType.toLowerCase().startsWith("image/")) {
      void response.body?.cancel()
      return null
    }
    return response
  } catch {
    return null
  }
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params
  const segments = sanitizeSegments(key)
  if (!segments) {
    return Response.json({ error: "Invalid media path" }, { status: 400 })
  }

  const encodedPath = segments.map((segment) => encodeURIComponent(segment)).join("/")
  const primaryBase = apiBaseUrl()
  let upstream = await fetchMediaFromBase(primaryBase, encodedPath)

  if (
    !upstream &&
    process.env.NODE_ENV !== "production" &&
    primaryBase !== "http://127.0.0.1:4000"
  ) {
    upstream = await fetchMediaFromBase("http://127.0.0.1:4000", encodedPath)
  }

  if (!upstream) {
    return Response.json({ error: "Media not found" }, { status: 404 })
  }

  const contentType = upstream.headers.get("content-type") ?? "image/webp"
  const headers: Record<string, string> = {
    "content-type": contentType,
    "cache-control": "public, max-age=31536000, immutable",
    "x-content-type-options": "nosniff",
  }
  const contentLength = upstream.headers.get("content-length")
  if (contentLength && !upstream.headers.has("content-encoding")) {
    headers["content-length"] = contentLength
  }

  return new Response(upstream.body, {
    status: 200,
    headers,
  })
}
