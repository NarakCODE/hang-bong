import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { after, before, describe, it } from "node:test"
import { eq, inArray } from "drizzle-orm"

import {
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
} from "@hangbong/contracts"
import {
  closeDb,
  ensureDefaultOrganizationForStore,
  getDb,
  productVariants,
  products,
  storeEntitlements,
  stores,
  users,
} from "@hangbong/db"

import { buildApp } from "../src/app.js"
import { redis } from "../src/lib/redis.js"
import { updateProduct } from "../src/modules/catalog/service.js"
import { updateStoreBasics } from "../src/modules/stores/service.js"
import {
  channelInboundQueue,
  channelOutboundQueue,
  telegramOutboundQueue,
} from "../src/queues.js"
import { cleanupTestStores } from "./helpers/cleanup.js"

const db = getDb()
const runId = randomUUID().slice(0, 8)
const createdUserIds: string[] = []
const createdStoreIds: string[] = []

async function seedStore() {
  const [owner] = await db
    .insert(users)
    .values({
      email: `cur-owner-${runId}@example.test`,
      passwordHash: "hash",
      displayName: "Currency Owner",
      approvalStatus: "approved",
    })
    .returning()
  createdUserIds.push(owner!.id)
  const name = "Currency Shop"
  const slug = `cur-shop-${runId}`.toLowerCase()
  const [store] = await db.transaction(async (tx) => {
    const { organizationId } = await ensureDefaultOrganizationForStore(tx, {
      userId: owner!.id,
      storeName: name,
      storeSlug: slug,
    })
    return tx
      .insert(stores)
      .values({
        organizationId,
        name,
        slug,
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig(name),
        uiConfigJson: defaultUiConfig(name),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: name,
          currency: "USD",
        }),
      })
      .returning()
  })
  createdStoreIds.push(store!.id)
  await db.insert(storeEntitlements).values({
    storeId: store!.id,
    plan: "pro",
    maxProducts: 100,
    khqrTier: "tier1",
    walletEnabled: true,
  })
  const [product] = await db
    .insert(products)
    .values({
      storeId: store!.id,
      name: "Iced Latte",
      nameKm: "ឡាតេទឹកកក",
      fulfillmentType: "physical",
      active: true,
    })
    .returning()
  const [variant] = await db
    .insert(productVariants)
    .values({
      storeId: store!.id,
      productId: product!.id,
      title: "Regular",
      sku: `CUR-${runId}`,
      priceMinor: 225,
      currency: "USD",
      stockQty: 5,
    })
    .returning()
  return { store: store!, product: product!, variant: variant! }
}

async function readVariant(id: string) {
  const [row] = await db
    .select({
      currency: productVariants.currency,
      priceMinor: productVariants.priceMinor,
    })
    .from(productVariants)
    .where(eq(productVariants.id, id))
  return row
}

describe("Store currency", () => {
  let app: Awaited<ReturnType<typeof buildApp>>

  before(async () => {
    app = await buildApp()
  })

  after(async () => {
    await cleanupTestStores(db, createdStoreIds)
    await db
      .delete(users)
      .where(inArray(users.id, createdUserIds))
      .catch(() => {})
    await app?.close().catch(() => {})
    await Promise.allSettled([
      telegramOutboundQueue.close(),
      channelInboundQueue.close(),
      channelOutboundQueue.close(),
    ])
    await redis.quit().catch(() => {})
    await closeDb().catch(() => {})
  })

  it("keeps product prices in the store currency", async () => {
    const { store, product, variant } = await seedStore()

    await updateStoreBasics(store.id, { currency: "KHR" })
    assert.deepEqual(await readVariant(variant.id), {
      currency: "KHR",
      priceMinor: 9225,
    })

    // Saving the same currency again must not convert twice.
    await updateStoreBasics(store.id, { currency: "KHR" })
    assert.equal((await readVariant(variant.id))?.priceMinor, 9225)

    await updateStoreBasics(store.id, { currency: "USD" })
    assert.deepEqual(await readVariant(variant.id), {
      currency: "USD",
      priceMinor: 225,
    })

    // A variant left in the old currency is repaired when its product is saved.
    await db
      .update(productVariants)
      .set({ currency: "KHR" })
      .where(eq(productVariants.id, variant.id))
    await updateProduct(store.id, product.id, {
      variants: [
        {
          id: variant.id,
          title: "Regular",
          sku: variant.sku,
          priceMinor: 350,
        },
      ],
    })
    assert.deepEqual(await readVariant(variant.id), {
      currency: "USD",
      priceMinor: 350,
    })
  })
})
