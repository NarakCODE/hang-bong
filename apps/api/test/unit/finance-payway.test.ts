import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { inflateRawSync } from "node:zlib"

import { computePaywayHash, verifyPaywayCallbackHash } from "@hangbong/db"

import {
  CSV_UTF8_BOM,
  buildFinanceExportFilename,
  buildFinanceXlsxBuffer,
  escapeCsvCell,
  formatFinanceCsvHeader,
  formatFinanceCsvRow,
  resolveFinanceDateRange,
  toFinanceExportRow,
} from "../../src/modules/finance/export-pure.js"
import {
  computeCheckoutChargeMinor,
  isPaywayApprovedStatus,
  isPaywayFailedStatus,
  resolvePaywayCallbackSecret,
  serializePaymentTransactionDto,
} from "../../src/modules/finance/payway-pure.js"

function extractZipEntry(zip: Buffer, targetName: string): string {
  let offset = 0
  while (offset + 30 <= zip.length) {
    const sig = zip.readUInt32LE(offset)
    if (sig !== 0x04034b50) break
    const compressedSize = zip.readUInt32LE(offset + 18)
    const nameLen = zip.readUInt16LE(offset + 26)
    const extraLen = zip.readUInt16LE(offset + 28)
    const name = zip
      .subarray(offset + 30, offset + 30 + nameLen)
      .toString("utf8")
    const dataStart = offset + 30 + nameLen + extraLen
    const dataEnd = dataStart + compressedSize
    if (name === targetName) {
      return inflateRawSync(zip.subarray(dataStart, dataEnd)).toString("utf8")
    }
    offset = dataEnd
  }
  throw new Error(`Entry ${targetName} not found`)
}

describe("finance export and PayWay helpers", () => {
  it("formats UTF-8 BOM RFC-4180 CSV rows including Khmer text and quotes", () => {
    assert.equal(escapeCsvCell('a,"b"\nc'), '"a,""b""\nc"')
    assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0")
    assert.equal(escapeCsvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)")
    assert.equal(escapeCsvCell(-250), "-250")
    const header = formatFinanceCsvHeader()
    assert.equal(header.startsWith(CSV_UTF8_BOM), true)

    const row = toFinanceExportRow({
      id: "tx-1",
      tranId: "HB123",
      orderId: "ord-1",
      provider: "aba_payway",
      paymentOption: "abapay_khqr",
      method: "aba_payway",
      txType: "full",
      status: "succeeded",
      currency: "USD",
      amountMinor: 1250,
      exchangeRateKhr: 4100,
      settledAt: new Date("2026-12-03T10:00:00.000Z"),
      createdAt: new Date("2026-12-03T09:59:00.000Z"),
    })
    const csvLine = formatFinanceCsvRow(row)
    assert.equal(
      csvLine,
      "tx-1,HB123,ord-1,aba_payway,abapay_khqr,full,succeeded,USD,1250,12.50,4100,2026-12-03T10:00:00.000Z,2026-12-03T09:59:00.000Z\r\n"
    )
    assert.equal(
      buildFinanceExportFilename("2026-12-01", "2026-12-03", "xlsx"),
      "hangbong-finance-2026-12-01-2026-12-03.xlsx"
    )
    assert.deepEqual(resolveFinanceDateRange("2026-12-10", "2026-12-01"), {
      from: "2026-12-01",
      to: "2026-12-10",
    })
  })

  it("builds a valid OOXML XLSX archive with deflated worksheet XML", () => {
    const xlsx = buildFinanceXlsxBuffer([
      toFinanceExportRow({
        id: "tx-khr-1",
        tranId: "HBKHR",
        orderId: "ord-2",
        provider: "cod",
        paymentOption: "cod",
        method: "cod",
        txType: "full",
        status: "succeeded",
        currency: "KHR",
        amountMinor: 41000,
        exchangeRateKhr: 4100,
        settledAt: null,
        createdAt: "2026-12-03T11:00:00.000Z",
      }),
    ])

    assert.equal(xlsx.readUInt32LE(0), 0x04034b50)
    const sheetXml = extractZipEntry(xlsx, "xl/worksheets/sheet1.xml")
    assert.match(sheetXml, /Transaction ID/)
    assert.match(sheetXml, /HBKHR/)
    assert.match(sheetXml, /<v>41000<\/v>/)
  })

  it("enforces production callback secrets and verifies PayWay signatures", () => {
    assert.equal(
      resolvePaywayCallbackSecret({
        configuredApiKey: null,
        environment: "production",
        nodeEnv: "production",
        mockMode: true,
      }),
      null
    )
    assert.equal(
      resolvePaywayCallbackSecret({
        configuredApiKey: null,
        environment: "sandbox",
        nodeEnv: "production",
        mockMode: false,
      }),
      null
    )
    assert.equal(
      resolvePaywayCallbackSecret({
        configuredApiKey: null,
        environment: "sandbox",
        nodeEnv: "development",
        mockMode: false,
      }),
      "mock-payway-key"
    )
    assert.equal(
      resolvePaywayCallbackSecret({
        configuredApiKey: "live-key",
        environment: "production",
        nodeEnv: "production",
      }),
      "live-key"
    )

    const hash = computePaywayHash("HB100APV10", "live-key")
    assert.equal(
      verifyPaywayCallbackHash({
        tranId: "HB100",
        status: "0",
        apv: "APV1",
        hash,
        apiKey: "live-key",
      }),
      true
    )
    assert.equal(
      verifyPaywayCallbackHash({
        tranId: "HB100",
        status: "0",
        apv: "APV1",
        hash: "tampered",
        apiKey: "live-key",
      }),
      false
    )
    assert.equal(isPaywayApprovedStatus("00"), true)
    assert.equal(isPaywayApprovedStatus("APPROVED"), true)
    assert.equal(isPaywayFailedStatus("DECLINED"), true)
  })

  it("computes deposit and balance checkout amounts and serializes transactions", () => {
    assert.equal(
      computeCheckoutChargeMinor({
        txType: "deposit",
        orderRemainingMinor: 10000,
        allowDeposits: true,
        defaultDepositPercent: 30,
      }),
      3000
    )
    assert.equal(
      computeCheckoutChargeMinor({
        requestedAmountMinor: 12000,
        txType: "balance",
        orderRemainingMinor: 10000,
        allowDeposits: true,
        defaultDepositPercent: 30,
      }),
      null
    )

    const dto = serializePaymentTransactionDto({
      id: "tx-1",
      storeId: "s-1",
      orderId: "o-1",
      provider: "aba_payway",
      method: "aba_payway",
      tranId: "HB999",
      txType: "deposit",
      paymentOption: "abapay_deeplink",
      amountMinor: 3000,
      currency: "USD",
      exchangeRateKhr: 4100,
      status: "pending",
      externalRef: null,
      checkoutUrl: "https://checkout.payway.local/1",
      abapayDeeplink: "abamobilebank://pay",
      settledAt: null,
      createdAt: new Date("2026-12-03T12:00:00.000Z"),
      updatedAt: new Date("2026-12-03T12:00:00.000Z"),
    })
    assert.equal(dto.settledAt, null)
    assert.equal(dto.abapayDeeplink, "abamobilebank://pay")
  })
})
