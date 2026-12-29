import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"

import type { PlatformRole } from "@hangbong/contracts"

import { env } from "../env.js"

export type AuthMethod = "pwd" | "oauth" | "otp"

export type JwtClaims = {
  sub: string
  email: string | null
  platformRole: PlatformRole
  mfaEnabled: boolean
  amr: AuthMethod[]
  typ: "access" | "mfa" | "mcp_access"
  sv: number
  jti?: string
  scope?: string[]
  iat: number
  exp: number
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url")
}

export function signJwt(
  claims: Omit<JwtClaims, "iat" | "exp">,
  ttlSeconds: number
): string {
  const now = Math.floor(Date.now() / 1000)
  const header = encode({ alg: "HS256", typ: "JWT" })
  const body = encode({
    ...claims,
    jti: claims.jti ?? randomUUID(),
    iat: now,
    exp: now + ttlSeconds,
  })
  const data = `${header}.${body}`
  const signature = createHmac("sha256", env.JWT_SECRET)
    .update(data)
    .digest("base64url")
  return `${data}.${signature}`
}

export function verifyJwt(token: string): JwtClaims {
  const parts = token.split(".")
  if (parts.length !== 3) throw new Error("Invalid token")
  const header = parts[0]
  const body = parts[1]
  const signature = parts[2]
  if (!header || !body || !signature) throw new Error("Invalid token")
  const data = `${header}.${body}`
  const expected = createHmac("sha256", env.JWT_SECRET)
    .update(data)
    .digest("base64url")
  const left = Buffer.from(signature)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    throw new Error("Invalid token")
  }
  const payload = JSON.parse(
    Buffer.from(body, "base64url").toString("utf8")
  ) as Partial<JwtClaims>
  if (
    typeof payload.sub !== "string" ||
    (payload.email !== null && typeof payload.email !== "string") ||
    typeof payload.exp !== "number" ||
    typeof payload.sv !== "number" ||
    !Number.isInteger(payload.sv) ||
    payload.sv < 1 ||
    (payload.typ !== "access" &&
      payload.typ !== "mfa" &&
      payload.typ !== "mcp_access") ||
    !Array.isArray(payload.amr) ||
    (payload.jti !== undefined && typeof payload.jti !== "string") ||
    (payload.scope !== undefined &&
      (!Array.isArray(payload.scope) ||
        !payload.scope.every((s) => typeof s === "string")))
  ) {
    throw new Error("Invalid token")
  }
  if (payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("Expired token")
  }
  return payload as JwtClaims
}
