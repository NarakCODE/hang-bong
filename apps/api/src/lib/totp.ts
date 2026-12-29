import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20))
}

export function totpCode(secret: string, at = Date.now()): string {
  const counter = Math.floor(at / 1000 / 30)
  const buffer = Buffer.alloc(8)
  buffer.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac("sha1", base32Decode(secret))
    .update(buffer)
    .digest()
  const offset = (digest[digest.length - 1] ?? 0) & 0xf
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    ((digest[offset + 1] ?? 0) << 16) |
    ((digest[offset + 2] ?? 0) << 8) |
    (digest[offset + 3] ?? 0)
  return (binary % 1_000_000).toString().padStart(6, "0")
}

export function verifyTotpWithStep(
  secret: string,
  code: string,
  at = Date.now()
): number | null {
  if (!/^\d{6}$/.test(code)) return null
  const baseStep = Math.floor(at / 1000 / 30)
  for (const skew of [-1, 0, 1]) {
    const candidate = totpCode(secret, at + skew * 30_000)
    const left = Buffer.from(candidate)
    const right = Buffer.from(code)
    if (left.length === right.length && timingSafeEqual(left, right))
      return baseStep + skew
  }
  return null
}

export function verifyTotp(
  secret: string,
  code: string,
  at = Date.now()
): boolean {
  return verifyTotpWithStep(secret, code, at) !== null
}

export function otpauthUrl(secret: string, email: string): string {
  const label = encodeURIComponent(`HangBong:${email}`)
  return `otpauth://totp/${label}?secret=${secret}&issuer=HangBong&digits=6&period=30`
}

function base32Encode(data: Buffer): string {
  let bits = ""
  for (const byte of data) bits += byte.toString(2).padStart(8, "0")
  let output = ""
  for (let index = 0; index < bits.length; index += 5) {
    const chunk = bits.slice(index, index + 5).padEnd(5, "0")
    output += ALPHABET[Number.parseInt(chunk, 2)] ?? ""
  }
  return output
}

function base32Decode(secret: string): Buffer {
  const cleaned = secret.replace(/=+$/g, "").toUpperCase()
  let bits = ""
  for (const char of cleaned) {
    const value = ALPHABET.indexOf(char)
    if (value < 0) throw new Error("Invalid TOTP secret")
    bits += value.toString(2).padStart(5, "0")
  }
  const bytes: number[] = []
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2))
  }
  return Buffer.from(bytes)
}
