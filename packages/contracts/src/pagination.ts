import { z } from "zod"

export const cursorQuerySchema = z.object({
  cursor: z.string().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(80).optional(),
})

export type CursorQuery = z.infer<typeof cursorQuerySchema>

export type PageMeta = {
  nextCursor: string | null
  hasMore: boolean
}

export function pageEnvelope<T>(
  data: T[],
  meta: PageMeta
): {
  data: T[]
  meta: PageMeta
} {
  return { data, meta }
}
