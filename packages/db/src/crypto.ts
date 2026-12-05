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
const VERSIONED_PREFIX_RE = /^v2:(\d+):(.+)$/

const keyCache = new Map<string, Buffer>()

function decodeMasterKey(raw: string, envName: string): Buffer {
  const cacheKey = `${envName}:${raw}`
  const cached = keyCache.get(cacheKey)
  if (cached) return cached

  const decoded = /^[0-9a-fA-F]{64}$/.test(raw)
    ? Buffer.from(raw, "hex")
    : Buffer.from(raw, "base64")
  if (decoded.length !== 32) {
    throw new Error(`${envName} must decode to 32 bytes`)
  }
  keyCache.set(cacheKey, decoded)
  return decoded
}

export function getActiveEncryptionKeyVersion(): number {
  const raw = process.env.MASTER_ENCRYPTION_KEY_VERSION?.trim()
  if (!raw) return 1
  const parsed = Number(raw)
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error(
      "MASTER_ENCRYPTION_KEY_VERSION must be a positive integer"
    )
  }
  return parsed
}

function resolveMasterKey(keyVersion: number): Buffer {
  if (!Number.isInteger(keyVersion) || keyVersion < 1) {
    throw new Error("Invalid encryption key version")
  }
  if (keyVersion === 1) {
    const rawV1 =
      process.env.MASTER_ENCRYPTION_KEY_V1?.trim() ||
      process.env.MASTER_ENCRYPTION_KEY?.trim()
    if (!rawV1) {
      throw new Error("MASTER_ENCRYPTION_KEY is required")
    }
    return decodeMasterKey(rawV1, "MASTER_ENCRYPTION_KEY")
  }
  const envName = `MASTER_ENCRYPTION_KEY_V${keyVersion}`
  const raw = process.env[envName]?.trim()
  if (!raw) {
    throw new Error(`${envName} is required`)
  }
  return decodeMasterKey(raw, envName)
}

export function extractCiphertextKeyVersion(ciphertext: string): number {
  const match = VERSIONED_PREFIX_RE.exec(ciphertext)
  if (!match) return 1
  const parsed = Number(match[1])
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1
}

export function encryptSecretWithVersion(
  plaintext: string,
  keyVersion: number = getActiveEncryptionKeyVersion()
): { ciphertext: string; keyVersion: number } {
  const key = resolveMasterKey(keyVersion)
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  const encoded = Buffer.concat([iv, tag, encrypted]).toString("base64")
  return {
    ciphertext: `v2:${keyVersion}:${encoded}`,
    keyVersion,
  }
}

export function encryptSecret(plaintext: string): string {
  const key = resolveMasterKey(1)
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return Buffer.concat([iv, tag, encrypted]).toString("base64")
}

export function decryptSecret(
  ciphertext: string,
  explicitKeyVersion?: number
): string {
  try {
    const match = VERSIONED_PREFIX_RE.exec(ciphertext)
    const keyVersion = match
      ? Number(match[1])
      : (explicitKeyVersion ?? 1)
    const encodedPayload = match ? match[2]! : ciphertext

    const payload = Buffer.from(encodedPayload, "base64")
    if (payload.length <= IV_LENGTH + TAG_LENGTH) {
      throw new Error("short")
    }
    const iv = payload.subarray(0, IV_LENGTH)
    const tag = payload.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH)
    const data = payload.subarray(IV_LENGTH + TAG_LENGTH)
    const decipher = createDecipheriv(
      ALGORITHM,
      resolveMasterKey(keyVersion),
      iv
    )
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
