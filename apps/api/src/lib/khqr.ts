import { createRequire } from "node:module"

import {
  minorToKhqrAmount,
  type Currency,
  type PaymentConfig,
} from "@hangbong/contracts"

const require = createRequire(import.meta.url)

type KhqrResponse = {
  status: { code: number; message: string | null }
  data: { qr: string; md5: string } | null
}

const bakong = require("bakong-khqr") as {
  BakongKHQR: new () => {
    generateIndividual(info: unknown): KhqrResponse
    generateMerchant(info: unknown): KhqrResponse
  }
  IndividualInfo: new (
    accountId: string,
    merchantName: string,
    merchantCity: string,
    optional?: Record<string, unknown>
  ) => unknown
  MerchantInfo: new (
    accountId: string,
    merchantName: string,
    merchantCity: string,
    merchantId: string,
    acquiringBank: string,
    optional?: Record<string, unknown>
  ) => unknown
  khqrData: { currency: { usd: number; khr: number } }
}

export function generateKhqr(input: {
  config: PaymentConfig
  amountMinor: number
  currency: Currency
  billNumber: string
  storeLabel: string
}): { qr: string; md5: string } {
  if (!input.config.bakongAccountId) {
    throw new Error("Bakong account is not configured")
  }
  const optional: Record<string, unknown> = {
    currency:
      input.currency === "USD"
        ? bakong.khqrData.currency.usd
        : bakong.khqrData.currency.khr,
    amount: minorToKhqrAmount(input.amountMinor, input.currency),
    billNumber: input.billNumber.slice(0, 25),
    storeLabel: input.storeLabel.slice(0, 25),
    terminalLabel: "HangBong",
    expirationTimestamp: Date.now() + 15 * 60 * 1000,
    ...(input.config.accountInformation?.trim()
      ? { accountInformation: input.config.accountInformation.trim().slice(0, 32) }
      : {}),
    ...(input.config.acquiringBank?.trim()
      ? { acquiringBank: input.config.acquiringBank.trim().slice(0, 32) }
      : {}),
  }
  const merchantName = input.config.merchantName.slice(0, 25)
  const merchantCity = input.config.merchantCity.slice(0, 15)
  const khqr = new bakong.BakongKHQR()
  const response =
    input.config.accountKind === "merchant" &&
    input.config.merchantId &&
    input.config.acquiringBank
      ? khqr.generateMerchant(
          new bakong.MerchantInfo(
            input.config.bakongAccountId,
            merchantName,
            merchantCity,
            input.config.merchantId.slice(0, 32),
            input.config.acquiringBank.slice(0, 32),
            optional
          )
        )
      : khqr.generateIndividual(
          new bakong.IndividualInfo(
            input.config.bakongAccountId,
            merchantName,
            merchantCity,
            optional
          )
        )
  if (response.status.code !== 0 || !response.data?.qr || !response.data.md5) {
    throw new Error(response.status.message ?? "KHQR generation failed")
  }
  return { qr: response.data.qr, md5: response.data.md5 }
}
