import { deflateRawSync } from "node:zlib"

import type { Currency } from "@hangbong/contracts"

export const CSV_UTF8_BOM = "\uFEFF"

export const FINANCE_EXPORT_HEADERS = [
  "Transaction ID",
  "Tran ID",
  "Order ID",
  "Provider",
  "Payment Option",
  "Type",
  "Status",
  "Currency",
  "Amount Minor",
  "Amount",
  "Exchange Rate KHR",
  "Settled At",
  "Created At",
] as const

export type FinanceExportRow = {
  id: string
  tranId: string | null
  orderId: string | null
  provider: string
  paymentOption: string | null
  txType: string
  status: string
  currency: string
  amountMinor: number
  exchangeRateKhr: number | null
  settledAt: string | null
  createdAt: string
}

export function resolveFinanceDateRange(
  from?: string,
  to?: string,
  now: Date = new Date()
): { from: string; to: string } {
  const endStr = to ?? now.toISOString().slice(0, 10)
  const startDate = new Date(now.getTime() - 29 * 86_400_000)
  const startStr = from ?? startDate.toISOString().slice(0, 10)
  return startStr <= endStr
    ? { from: startStr, to: endStr }
    : { from: endStr, to: startStr }
}

export function buildFinanceExportFilename(
  from: string,
  to: string,
  format: "csv" | "xlsx"
): string {
  return `hangbong-finance-${from}-${to}.${format}`
}

const CSV_FORMULA_PREFIX_RE = /^[\t\r ]*[=+\-@]/

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ""
  let text = String(value)
  if (typeof value === "string" && CSV_FORMULA_PREFIX_RE.test(text)) {
    text = `'${text}`
  }
  if (
    text.includes(",") ||
    text.includes('"') ||
    text.includes("\n") ||
    text.includes("\r")
  ) {
    return `"${text.replaceAll('"', '""')}"`
  }
  return text
}

function formatMinorDecimal(amountMinor: number, currency: string): string {
  if (currency === "KHR") return String(amountMinor)
  return (amountMinor / 100).toFixed(2)
}

export function toFinanceExportRow(tx: {
  id: string
  tranId: string | null
  orderId: string | null
  provider: string
  paymentOption: string | null
  method: string
  txType: string
  status: string
  currency: string
  amountMinor: number
  exchangeRateKhr: number | null
  settledAt: Date | string | null
  createdAt: Date | string
}): FinanceExportRow {
  return {
    id: tx.id,
    tranId: tx.tranId,
    orderId: tx.orderId,
    provider: tx.provider,
    paymentOption: tx.paymentOption ?? tx.method,
    txType: tx.txType,
    status: tx.status,
    currency: tx.currency as Currency,
    amountMinor: tx.amountMinor,
    exchangeRateKhr: tx.exchangeRateKhr,
    settledAt:
      tx.settledAt instanceof Date
        ? tx.settledAt.toISOString()
        : (tx.settledAt ?? null),
    createdAt:
      tx.createdAt instanceof Date ? tx.createdAt.toISOString() : tx.createdAt,
  }
}

export function formatFinanceCsvHeader(): string {
  return `${CSV_UTF8_BOM}${FINANCE_EXPORT_HEADERS.map(escapeCsvCell).join(",")}\r\n`
}

export function formatFinanceCsvRow(row: FinanceExportRow): string {
  const cells = [
    row.id,
    row.tranId ?? "",
    row.orderId ?? "",
    row.provider,
    row.paymentOption ?? "",
    row.txType,
    row.status,
    row.currency,
    row.amountMinor,
    formatMinorDecimal(row.amountMinor, row.currency),
    row.exchangeRateKhr ?? "",
    row.settledAt ?? "",
    row.createdAt,
  ]
  return `${cells.map(escapeCsvCell).join(",")}\r\n`
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;")
}

function columnLetter(colIndex: number): string {
  let index = colIndex
  let label = ""
  while (index >= 0) {
    label = String.fromCharCode((index % 26) + 65) + label
    index = Math.floor(index / 26) - 1
  }
  return label
}

function xmlStringCell(ref: string, value: string): string {
  return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`
}

function xmlNumberCell(ref: string, value: number): string {
  return `<c r="${ref}" t="n"><v>${value}</v></c>`
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[i] = c >>> 0
  }
  return table
})()

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]!) & 0xff]! ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function buildZipArchive(
  entries: ReadonlyArray<{ name: string; content: string | Buffer }>
): Buffer {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, "utf8")
    const raw = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, "utf8")
    const compressed = deflateRawSync(raw)
    const crc = crc32(raw)

    const localHeader = Buffer.alloc(30)
    localHeader.writeUInt32LE(0x04034b50, 0)
    localHeader.writeUInt16LE(20, 4) // version needed
    localHeader.writeUInt16LE(0x0800, 6) // UTF-8 flag
    localHeader.writeUInt16LE(8, 8) // deflate
    localHeader.writeUInt16LE(0, 10)
    localHeader.writeUInt16LE(0, 12)
    localHeader.writeUInt32LE(crc, 14)
    localHeader.writeUInt32LE(compressed.length, 18)
    localHeader.writeUInt32LE(raw.length, 22)
    localHeader.writeUInt16LE(nameBytes.length, 26)
    localHeader.writeUInt16LE(0, 28)

    localParts.push(localHeader, nameBytes, compressed)

    const centralHeader = Buffer.alloc(46)
    centralHeader.writeUInt32LE(0x02014b50, 0)
    centralHeader.writeUInt16LE(20, 4)
    centralHeader.writeUInt16LE(20, 6)
    centralHeader.writeUInt16LE(0x0800, 8)
    centralHeader.writeUInt16LE(8, 10)
    centralHeader.writeUInt16LE(0, 12)
    centralHeader.writeUInt16LE(0, 14)
    centralHeader.writeUInt32LE(crc, 16)
    centralHeader.writeUInt32LE(compressed.length, 20)
    centralHeader.writeUInt32LE(raw.length, 24)
    centralHeader.writeUInt16LE(nameBytes.length, 28)
    centralHeader.writeUInt16LE(0, 30)
    centralHeader.writeUInt16LE(0, 32)
    centralHeader.writeUInt16LE(0, 34)
    centralHeader.writeUInt16LE(0, 36)
    centralHeader.writeUInt32LE(0, 38)
    centralHeader.writeUInt32LE(offset, 42)

    centralParts.push(centralHeader, nameBytes)
    offset += localHeader.length + nameBytes.length + compressed.length
  }

  const centralDir = Buffer.concat(centralParts)
  const endRecord = Buffer.alloc(22)
  endRecord.writeUInt32LE(0x06054b50, 0)
  endRecord.writeUInt16LE(0, 4)
  endRecord.writeUInt16LE(0, 6)
  endRecord.writeUInt16LE(entries.length, 8)
  endRecord.writeUInt16LE(entries.length, 10)
  endRecord.writeUInt32LE(centralDir.length, 12)
  endRecord.writeUInt32LE(offset, 16)
  endRecord.writeUInt16LE(0, 20)

  return Buffer.concat([...localParts, centralDir, endRecord])
}

/**
 * Builds a minimal zero-dependency OOXML (.xlsx) workbook using DEFLATE compression.
 */
export function buildFinanceXlsxBuffer(rows: ReadonlyArray<FinanceExportRow>): Buffer {
  const sheetRows: string[] = []

  const headerCells = FINANCE_EXPORT_HEADERS.map((header, idx) =>
    xmlStringCell(`${columnLetter(idx)}1`, header)
  ).join("")
  sheetRows.push(`<row r="1">${headerCells}</row>`)

  rows.forEach((row, index) => {
    const r = index + 2
    const amountNum =
      row.currency === "KHR"
        ? row.amountMinor
        : Number((row.amountMinor / 100).toFixed(2))
    const cells = [
      xmlStringCell(`A${r}`, row.id),
      xmlStringCell(`B${r}`, row.tranId ?? ""),
      xmlStringCell(`C${r}`, row.orderId ?? ""),
      xmlStringCell(`D${r}`, row.provider),
      xmlStringCell(`E${r}`, row.paymentOption ?? ""),
      xmlStringCell(`F${r}`, row.txType),
      xmlStringCell(`G${r}`, row.status),
      xmlStringCell(`H${r}`, row.currency),
      xmlNumberCell(`I${r}`, row.amountMinor),
      xmlNumberCell(`J${r}`, amountNum),
      row.exchangeRateKhr !== null
        ? xmlNumberCell(`K${r}`, row.exchangeRateKhr)
        : xmlStringCell(`K${r}`, ""),
      xmlStringCell(`L${r}`, row.settledAt ?? ""),
      xmlStringCell(`M${r}`, row.createdAt),
    ].join("")
    sheetRows.push(`<row r="${r}">${cells}</row>`)
  })

  const sheetXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<sheetData>${sheetRows.join("")}</sheetData>`,
    "</worksheet>",
  ].join("")

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    "</Types>",
  ].join("")

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    "</Relationships>",
  ].join("")

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    "<sheets>",
    '<sheet name="Finance" sheetId="1" r:id="rId1"/>',
    "</sheets>",
    "</workbook>",
  ].join("")

  const workbookRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    "</Relationships>",
  ].join("")

  const stylesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>',
    '<fills count="1"><fill><patternFill patternType="none"/></fill></fills>',
    '<borders count="1"><border/></borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>',
    "</styleSheet>",
  ].join("")

  return buildZipArchive([
    { name: "[Content_Types].xml", content: contentTypesXml },
    { name: "_rels/.rels", content: rootRelsXml },
    { name: "xl/workbook.xml", content: workbookXml },
    { name: "xl/_rels/workbook.xml.rels", content: workbookRelsXml },
    { name: "xl/styles.xml", content: stylesXml },
    { name: "xl/worksheets/sheet1.xml", content: sheetXml },
  ])
}
