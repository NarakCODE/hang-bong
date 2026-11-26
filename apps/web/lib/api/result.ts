import { z } from "zod"

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string }

export type ApiCall = {
  idempotencyKey?: string
  impersonationSessionId?: string
}

export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message)
  }
}

export function requireUuid(value: string, label: string): string {
  if (!z.uuid().safeParse(value).success) {
    throw new ApiClientError(
      400,
      "VALIDATION_ERROR",
      `${label} is not a valid id.`
    )
  }
  return value
}

export function invalidInput(error: z.ZodError): never {
  const message = error.issues[0]?.message ?? "Check the submitted fields."
  throw new ApiClientError(400, "VALIDATION_ERROR", message)
}

export async function settle<T>(work: () => Promise<T>): Promise<ApiResult<T>> {
  try {
    return { ok: true, data: await work() }
  } catch (error) {
    rethrowNext(error)
    if (error instanceof ApiClientError) {
      return {
        ok: false,
        status: error.status,
        code: error.code,
        message: error.message,
      }
    }
    throw error
  }
}

function rethrowNext(error: unknown): void {
  if (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof error.digest === "string" &&
    error.digest.startsWith("NEXT_")
  ) {
    throw error
  }
}
