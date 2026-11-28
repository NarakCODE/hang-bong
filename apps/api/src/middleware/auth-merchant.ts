import type { FastifyReply, FastifyRequest } from "fastify"

import {
  ERROR_CODES,
  hasPlatformPermission,
  type PlatformPermission,
} from "@hangbong/contracts"
import { eq } from "drizzle-orm"
import { getDb, users } from "@hangbong/db"

import { AppError } from "../lib/errors.js"
import { verifyJwt } from "../lib/jwt.js"
import type { AuthContext } from "../types.js"

const db = getDb()

function readToken(request: FastifyRequest): string | null {
  const header = request.headers.authorization
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice("Bearer ".length).trim()
  }
  const cookie = request.cookies.hb_session
  return cookie && cookie.length > 0 ? cookie : null
}

export async function requireUser(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const token = readToken(request)
  if (!token) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  let claims
  try {
    claims = verifyJwt(token)
  } catch {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  if (claims.typ !== "access") {
    throw new AppError(
      ERROR_CODES.MFA_REQUIRED,
      401,
      "Finish multi-factor sign-in"
    )
  }
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, claims.sub))
    .limit(1)
  if (
    !user ||
    typeof claims.sv !== "number" ||
    claims.sv !== user.sessionVersion
  ) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
  }
  const auth: AuthContext = {
    userId: user.id,
    email: user.email,
    platformRole: user.platformRole,
    mfaEnabled: user.mfaEnabled,
    amr: claims.amr,
  }
  request.auth = auth
}

export function requirePlatformPermission(permission: PlatformPermission) {
  return async function requirePlatform(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    await requireUser(request, reply)
    const auth = request.auth
    if (!auth) {
      throw new AppError(ERROR_CODES.UNAUTHENTICATED, 401, "Sign in required")
    }
    if (!auth.mfaEnabled || !auth.amr.includes("otp")) {
      throw new AppError(
        ERROR_CODES.MFA_REQUIRED,
        403,
        "Platform admin routes require MFA"
      )
    }
    if (!hasPlatformPermission(auth.platformRole, permission)) {
      throw new AppError(
        ERROR_CODES.FORBIDDEN,
        403,
        "Platform permission denied"
      )
    }
  }
}
