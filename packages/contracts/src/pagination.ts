import { z } from "zod"

export const cursorQuerySchema = z.object({
  cursor: z.string().min(1).max(256).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(80).optional(),
})

export type CursorQuery = z.infer<typeof cursorQuerySchema>

export const pageMetaSchema = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).optional(),
  total: z.number().int().min(0).optional(),
  totalPages: z.number().int().min(0).optional(),
})

export type PageMeta = z.infer<typeof pageMetaSchema>

export const numberedPageMetaSchema = z.object({
  hasMore: z.boolean(),
  nextCursor: z.string().nullable(),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  totalPages: z.number().int().min(1),
})

export type NumberedPageMeta = z.infer<typeof numberedPageMetaSchema>
