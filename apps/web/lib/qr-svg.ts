/**
 * Minimal ISO/IEC 18004 QR Code matrix generator (Versions 1-10, Byte mode, ECC M)
 * with zero external dependencies so Entry Kit QR cards remain 100% scannable.
 */

const CAPACITY_BYTES_M = [0, 14, 26, 42, 62, 84, 106, 122, 152, 180, 213] as const
const TOTAL_DATA_CW_M = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216] as const
const EC_CW_PER_BLOCK_M = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26] as const
const BLOCKS_M: ReadonlyArray<
  readonly [g1Count: number, g1Data: number, g2Count: number, g2Data: number]
> = [
  [0, 0, 0, 0],
  [1, 16, 0, 0],
  [1, 28, 0, 0],
  [1, 44, 0, 0],
  [2, 32, 0, 0],
  [2, 43, 0, 0],
  [4, 27, 0, 0],
  [4, 31, 0, 0],
  [2, 38, 2, 39],
  [3, 36, 2, 37],
  [4, 43, 1, 44],
]

const ALIGNMENT_POSITIONS: ReadonlyArray<readonly number[]> = [
  [],
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
]

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255]!
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1])
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1)
    const factor = GF_EXP[i]!
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]!
      next[j + 1] ^= gfMul(poly[j]!, factor)
    }
    poly = next
  }
  return poly
}

function rsEncode(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount)
  const buffer = new Uint8Array(data.length + ecCount)
  buffer.set(data, 0)
  for (let i = 0; i < data.length; i += 1) {
    const coef = buffer[i]!
    if (coef === 0) continue
    for (let j = 0; j < gen.length; j += 1) {
      buffer[i + j] ^= gfMul(gen[j]!, coef)
    }
  }
  return buffer.slice(data.length)
}

function formatBitsForMask(mask: number): number {
  // ECC Level M = 00 -> 5-bit data = (0b00 << 3) | mask
  const data = mask & 0b111
  let rem = data << 10
  const poly = 0b10100110111
  for (let bit = 14; bit >= 10; bit -= 1) {
    if ((rem >> bit) & 1) {
      rem ^= poly << (bit - 10)
    }
  }
  return ((data << 10) | rem) ^ 0b101010000010010
}

function versionInfoBits(version: number): number {
  let rem = version << 12
  const poly = 0b1111100100101
  for (let bit = 17; bit >= 12; bit -= 1) {
    if ((rem >> bit) & 1) {
      rem ^= poly << (bit - 12)
    }
  }
  return (version << 12) | rem
}

function encodeByteCodewords(bytes: Uint8Array, version: number): Uint8Array {
  const totalData = TOTAL_DATA_CW_M[version]!
  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1)
    }
  }

  // Mode 0100 (Byte)
  pushBits(0b0100, 4)
  pushBits(bytes.length, version <= 9 ? 8 : 16)
  for (const byte of bytes) {
    pushBits(byte, 8)
  }

  const maxBits = totalData * 8
  const terminator = Math.min(4, maxBits - bits.length)
  pushBits(0, terminator)
  while (bits.length % 8 !== 0) bits.push(0)

  const out = new Uint8Array(totalData)
  for (let i = 0; i < bits.length / 8; i += 1) {
    let val = 0
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | bits[i * 8 + b]!
    }
    out[i] = val
  }

  let padToggle = 0
  for (let i = bits.length / 8; i < totalData; i += 1) {
    out[i] = padToggle === 0 ? 0xec : 0x11
    padToggle ^= 1
  }

  return out
}

function interleaveBlocks(dataCw: Uint8Array, version: number): Uint8Array {
  const [g1Count, g1Data, g2Count, g2Data] = BLOCKS_M[version]!
  const ecLen = EC_CW_PER_BLOCK_M[version]!
  const dataBlocks: Uint8Array[] = []
  const ecBlocks: Uint8Array[] = []
  let offset = 0

  for (let i = 0; i < g1Count; i += 1) {
    const slice = dataCw.slice(offset, offset + g1Data)
    offset += g1Data
    dataBlocks.push(slice)
    ecBlocks.push(rsEncode(slice, ecLen))
  }
  for (let i = 0; i < g2Count; i += 1) {
    const slice = dataCw.slice(offset, offset + g2Data)
    offset += g2Data
    dataBlocks.push(slice)
    ecBlocks.push(rsEncode(slice, ecLen))
  }

  const maxDataLen = Math.max(g1Data, g2Data)
  const result: number[] = []
  for (let col = 0; col < maxDataLen; col += 1) {
    for (const block of dataBlocks) {
      if (col < block.length) result.push(block[col]!)
    }
  }
  for (let col = 0; col < ecLen; col += 1) {
    for (const ec of ecBlocks) {
      result.push(ec[col]!)
    }
  }
  return new Uint8Array(result)
}

function penaltyScore(modules: Uint8Array, size: number): number {
  let score = 0
  const at = (x: number, y: number) => modules[y * size + x]!

  // Rule 1: runs of 5+ same color
  for (let y = 0; y < size; y += 1) {
    let run = 1
    for (let x = 1; x < size; x += 1) {
      if (at(x, y) === at(x - 1, y)) {
        run += 1
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else {
        run = 1
      }
    }
  }
  for (let x = 0; x < size; x += 1) {
    let run = 1
    for (let y = 1; y < size; y += 1) {
      if (at(x, y) === at(x, y - 1)) {
        run += 1
        if (run === 5) score += 3
        else if (run > 5) score += 1
      } else {
        run = 1
      }
    }
  }

  // Rule 2: 2x2 blocks
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const c = at(x, y)
      if (at(x + 1, y) === c && at(x, y + 1) === c && at(x + 1, y + 1) === c) {
        score += 3
      }
    }
  }

  return score
}

export function generateQrMatrix(text: string): {
  size: number
  modules: boolean[]
} {
  const bytes = new TextEncoder().encode(text)
  let version = 1
  while (version < CAPACITY_BYTES_M.length && bytes.length > CAPACITY_BYTES_M[version]!) {
    version += 1
  }
  if (version >= CAPACITY_BYTES_M.length) {
    version = CAPACITY_BYTES_M.length - 1
  }
  const clippedBytes = bytes.slice(0, CAPACITY_BYTES_M[version]!)
  const size = version * 4 + 17

  const functionMask = new Uint8Array(size * size)
  const baseModules = new Uint8Array(size * size)

  const setFn = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    functionMask[y * size + x] = 1
    baseModules[y * size + x] = dark ? 1 : 0
  }

  const placeFinder = (ox: number, oy: number) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        if (dx === -1 || dx === 7 || dy === -1 || dy === 7) {
          setFn(ox + dx, oy + dy, false)
        } else {
          const border = dx === 0 || dx === 6 || dy === 0 || dy === 6
          const inner = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4
          setFn(ox + dx, oy + dy, border || inner)
        }
      }
    }
  }

  placeFinder(0, 0)
  placeFinder(size - 7, 0)
  placeFinder(0, size - 7)

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFn(i, 6, i % 2 === 0)
    setFn(6, i, i % 2 === 0)
  }

  // Alignment patterns
  const align = ALIGNMENT_POSITIONS[version]!
  for (const ay of align) {
    for (const ax of align) {
      const overlapsFinder =
        (ax <= 8 && ay <= 8) ||
        (ax >= size - 9 && ay <= 8) ||
        (ax <= 8 && ay >= size - 9)
      if (overlapsFinder) continue
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const dark =
            Math.abs(dx) === 2 ||
            Math.abs(dy) === 2 ||
            (dx === 0 && dy === 0)
          setFn(ax + dx, ay + dy, dark)
        }
      }
    }
  }

  // Reserve format info cells & dark module
  setFn(8, size - 8, true)
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFn(8, i, false)
      setFn(i, 8, false)
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFn(size - 1 - i, 8, false)
    if (i < 7) setFn(8, size - 1 - i, false)
  }

  // Version info for versions >= 7
  if (version >= 7) {
    const vBits = versionInfoBits(version)
    for (let i = 0; i < 18; i += 1) {
      const bit = Boolean((vBits >> i) & 1)
      const row = Math.floor(i / 3)
      const col = size - 11 + (i % 3)
      setFn(col, row, bit)
      setFn(row, col, bit)
    }
  }

  const dataCw = encodeByteCodewords(clippedBytes, version)
  const finalCw = interleaveBlocks(dataCw, version)

  // Place data bits in zig-zag
  let bitIdx = 0
  const totalBits = finalCw.length * 8
  let upward = true
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right -= 1
    for (let step = 0; step < size; step += 1) {
      const y = upward ? size - 1 - step : step
      for (const x of [right, right - 1]) {
        if (functionMask[y * size + x] === 1) continue
        let dark = false
        if (bitIdx < totalBits) {
          const byte = finalCw[bitIdx >> 3]!
          dark = Boolean((byte >> (7 - (bitIdx & 7))) & 1)
          bitIdx += 1
        }
        baseModules[y * size + x] = dark ? 1 : 0
      }
    }
    upward = !upward
  }

  // Evaluate all 8 masks
  let bestMask = 0
  let bestScore = Number.POSITIVE_INFINITY
  let bestModules = baseModules

  const maskPredicate = (mask: number, x: number, y: number): boolean => {
    switch (mask) {
      case 0:
        return (x + y) % 2 === 0
      case 1:
        return y % 2 === 0
      case 2:
        return x % 3 === 0
      case 3:
        return (x + y) % 3 === 0
      case 4:
        return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0
      case 5:
        return ((x * y) % 2) + ((x * y) % 3) === 0
      case 6:
        return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0
      default:
        return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
    }
  }

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = new Uint8Array(baseModules)
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (functionMask[y * size + x] === 0 && maskPredicate(mask, x, y)) {
          candidate[y * size + x] ^= 1
        }
      }
    }

    const fmt = formatBitsForMask(mask)
    for (let i = 0; i < 15; i += 1) {
      const bit = ((fmt >> i) & 1) === 1 ? 1 : 0
      if (i < 6) candidate[i * size + 8] = bit
      else if (i < 8) candidate[(i + 1) * size + 8] = bit
      else candidate[(size - 15 + i) * size + 8] = bit

      if (i < 8) candidate[8 * size + (size - 1 - i)] = bit
      else if (i < 9) candidate[8 * size + 7] = bit
      else candidate[8 * size + (14 - i)] = bit
    }

    const score = penaltyScore(candidate, size)
    if (score < bestScore) {
      bestScore = score
      bestMask = mask
      bestModules = candidate
    }
  }

  void bestMask
  return {
    size,
    modules: Array.from(bestModules, (v) => v === 1),
  }
}
