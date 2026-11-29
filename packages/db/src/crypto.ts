import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"

const ALGORITHM = "aes-256-gcm"
const IV_LENGTH = 12
const TAG_LENGTH = 16

let cachedRawKey: string | undefined
let cachedMasterKey: Buffer | undefined

function masterKey(): Buffer {
  const raw = process.env.MASTER_ENCRYPTION_KEY?.trim()
  if (!raw) {
    throw new Error("MASTER_ENCRYPTION_KEY is required")
  }
  if (raw === cachedRawKey && cachedMasterKey) {
    return cachedMasterKey
  }
  const decoded = /^[0-9a-fA-F]{64}$/.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64")
  if (decoded.length !== 32) {
    throw new Error("MASTER_ENCRYPTION_KEY must decode to 32 bytes")
  }
  cachedRawKey = raw
  cachedMasterKey = decoded
  return decoded
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, masterKey(), iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString("base64")
}

export function decryptSecret(ciphertext: string): string {
  try {
    const payload = Buffer.from(ciphertext, "base64")
    if (payload.length <= IV_LENGTH + TAG_LENGTH) {
      throw new Error("short")
    }
    const iv = payload.subarray(0, IV_LENGTH)
    const tag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH)
    const data = payload.subarray(IV_LENGTH + TAG_LENGTH)
    const decipher = createDecipheriv(ALGORITHM, masterKey(), iv)
    decipher.setAuthTag(tag)
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      "utf8"
    )
  } catch {
    throw new Error("Failed to decrypt secret")
  }
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8")
  const right = Buffer.from(b, "utf8")
  if (left.length !== right.length) {
    timingSafeEqual(left, left)
    return false
  }
  return timingSafeEqual(left, right)
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex")
}

export function hashWebhookSecret(secret: string): string {
  return sha256Hex(secret)
}
