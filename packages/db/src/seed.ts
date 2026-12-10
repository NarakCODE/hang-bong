import { eq } from "drizzle-orm"
import argon2 from "argon2"

import {
  defaultBotUiConfig,
  defaultUiConfig,
  type PaymentConfig,
  type UiConfig,
} from "@hangbong/contracts"

import { applyAuditTrigger } from "./audit-trigger.js"
import { closeDb, getDb } from "./client.js"
import { encryptSecret, hashWebhookSecret } from "./crypto.js"
import { loadRootEnv } from "./load-env.js"
import {
  categories,
  channelConnections,
  channelContacts,
  channelCredentials,
  customerWallets,
  customers,
  digitalStockItems,
  productVariants,
  products,
  storeEntitlements,
  storeMembers,
  stores,
  users,
  walletTransactions,
} from "./schema.js"

loadRootEnv()

const STORE_ID = "11111111-1111-4111-8111-111111111111"
const OWNER_ID = "22222222-2222-4222-8222-222222222222"
const ADMIN_ID = "33333333-3333-4333-8333-333333333333"
const MEMBER_ID = "99999999-9999-4999-8999-999999999999"
const ENTITLEMENT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
const CHANNEL_CONN_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
const CHANNEL_CONTACT_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
const CUSTOMER_ID = "55555555-5555-4555-8555-555555555555"
const WALLET_ID = "66666666-6666-4666-8666-666666666666"
const WALLET_TX_ID = "66666666-6666-4666-8666-666666666667"

const CAT_ICED = "44444444-4444-4444-8444-444444444441"
const CAT_BEANS = "44444444-4444-4444-8444-444444444442"
const CAT_PASTRY = "44444444-4444-4444-8444-444444444443"
const CAT_TEA = "44444444-4444-4444-8444-444444444444"

const PROD_LATTE = "44444444-4444-4444-8444-444444444451"
const PROD_COLD = "44444444-4444-4444-8444-444444444452"
const PROD_MATCHA = "44444444-4444-4444-8444-444444444453"
const PROD_BEANS = "44444444-4444-4444-8444-444444444454"
const PROD_CROISSANT = "44444444-4444-4444-8444-444444444455"
const PROD_CAKE = "44444444-4444-4444-8444-444444444456"
const PROD_GIFT = "77777777-7777-4777-8777-777777777777"
const PROD_WORKSHOP = "88888888-8888-4888-8888-888888888888"

const VAR_LATTE_REG = "44444444-4444-4444-8444-444444444461"
const VAR_LATTE_LRG = "44444444-4444-4444-8444-444444444462"
const VAR_COLD = "44444444-4444-4444-8444-444444444463"
const VAR_MATCHA_REG = "44444444-4444-4444-8444-444444444464"
const VAR_MATCHA_LRG = "44444444-4444-4444-8444-444444444465"
const VAR_BEANS_WHL = "44444444-4444-4444-8444-444444444466"
const VAR_BEANS_ESP = "44444444-4444-4444-8444-444444444467"
const VAR_CROISSANT = "44444444-4444-4444-8444-444444444468"
const VAR_CAKE = "44444444-4444-4444-8444-444444444469"
const VAR_GIFT = "77777777-7777-4777-8777-777777777778"
const VAR_WORKSHOP = "88888888-8888-4888-8888-888888888889"

function required(name: string, fallback: string): string {
  const value = process.env[name]?.trim()
  return value && value.length > 0 ? value : fallback
}

const adminEmail = required("SEED_SUPER_ADMIN_EMAIL", "admin@hangbong.dev")
const adminPassword = required(
  "SEED_SUPER_ADMIN_PASSWORD",
  "HangBong-Super-Admin-1"
)
const adminTotp = required(
  "SEED_SUPER_ADMIN_TOTP_SECRET",
  "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP"
)
const ownerEmail = required("SEED_OWNER_EMAIL", "owner@roastco.shop")
const ownerPassword = required("SEED_OWNER_PASSWORD", "HangBong-Owner-1")
const webhookSecret = required(
  "SEED_WEBHOOK_SECRET",
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
)

const uiConfig: UiConfig = {
  ...defaultUiConfig("Roast & Co. Coffee"),
  tagline: "Freshly roasted beans delivered daily in Phnom Penh",
  announcement: "Free delivery in Phnom Penh on orders over $15.00",
  showAnnouncement: true,
  accentPreset: "cobalt",
  productLayout: "grid_2col",
  radius: "rounded",
  outOfStockBehavior: "show_badge",
  checkoutFields: { phone: true, address: true, note: true },
}

const paymentConfig: PaymentConfig = {
  mode: "emvco_khqr",
  tier: "tier1",
  accountKind: "individual",
  bakongAccountId: "roastco@aclb",
  merchantName: "Roast & Co. Coffee",
  merchantCity: "Phnom Penh",
  currency: "USD",
  deliveryFeeMinor: 150,
}

const db = getDb()
const existing = await db
  .select({ id: users.id })
  .from(users)
  .where(eq(users.email, adminEmail.toLowerCase()))

if (existing.length === 0) {
  const [adminHash, ownerHash] = await Promise.all([
    argon2.hash(adminPassword),
    argon2.hash(ownerPassword),
  ])
  await db.transaction(async (tx) => {
    await tx.insert(users).values([
      {
        id: ADMIN_ID,
        email: adminEmail.toLowerCase(),
        passwordHash: adminHash,
        displayName: "HangBong Super Admin",
        platformRole: "super_admin",
        approvalStatus: "approved",
        mfaEnabled: true,
        mfaSecretEncrypted: encryptSecret(adminTotp),
      },
      {
        id: OWNER_ID,
        email: ownerEmail.toLowerCase(),
        passwordHash: ownerHash,
        displayName: "Sok Dara",
        platformRole: "user",
        approvalStatus: "approved",
        mfaEnabled: false,
      },
    ])
    await tx.insert(stores).values({
      id: STORE_ID,
      slug: "roastco",
      name: "Roast & Co. Coffee",
      location: "BKK1, Phnom Penh",
      currency: "USD",
      status: "active",
      supportHandle: "roastco_support",
      botUiConfigJson: defaultBotUiConfig("Roast & Co. Coffee"),
      uiConfigJson: uiConfig,
      paymentConfigJson: paymentConfig,
    })
    await tx.insert(channelConnections).values({
      id: CHANNEL_CONN_ID,
      storeId: STORE_ID,
      provider: "telegram",
      externalAccountId: "1000000001",
      displayName: "Roast & Co. Coffee Bot",
      handle: "roastco_kh_bot",
      status: "active",
      webhookSecretHash: hashWebhookSecret(webhookSecret),
      metadataJson: { source: "seed" },
    })
    await tx.insert(channelCredentials).values({
      storeId: STORE_ID,
      connectionId: CHANNEL_CONN_ID,
      encryptedToken: encryptSecret(
        "1000000001:AASeedBotTokenNotValidForTelegramCalls"
      ),
    })
    await tx.insert(storeMembers).values({
      id: MEMBER_ID,
      storeId: STORE_ID,
      userId: OWNER_ID,
      role: "owner",
      receiveOrderAlerts: true,
    })
    await tx.insert(storeEntitlements).values({
      id: ENTITLEMENT_ID,
      storeId: STORE_ID,
      plan: "free",
      maxProducts: 50,
      khqrTier: "tier1",
      walletEnabled: true,
    })
    await tx.insert(categories).values([
      {
        id: CAT_ICED,
        storeId: STORE_ID,
        name: "Iced coffee",
        nameKm: "កាហ្វេទឹកកក",
        sortOrder: 0,
        active: true,
      },
      {
        id: CAT_BEANS,
        storeId: STORE_ID,
        name: "Roasted beans",
        nameKm: "គ្រាប់កាហ្វេលីង",
        sortOrder: 1,
        active: true,
      },
      {
        id: CAT_PASTRY,
        storeId: STORE_ID,
        name: "Pastry",
        nameKm: "នំប៉័ង និងនំផ្អែម",
        sortOrder: 2,
        active: true,
      },
      {
        id: CAT_TEA,
        storeId: STORE_ID,
        name: "Matcha & tea",
        nameKm: "ម៉ាត់ឆា និងតែ",
        sortOrder: 3,
        active: true,
      },
    ])
    await tx.insert(products).values([
      {
        id: PROD_LATTE,
        storeId: STORE_ID,
        categoryId: CAT_ICED,
        name: "Iced Khmer latte",
        nameKm: "កាហ្វេទឹកដោះគោទឹកកក",
        description:
          "Double espresso pulled over Kampong Speu palm sugar condensed milk and cold-filtered milk.",
        fulfillmentType: "physical",
        active: true,
        imageLabel: "Iced latte",
      },
      {
        id: PROD_COLD,
        storeId: STORE_ID,
        categoryId: CAT_ICED,
        name: "Cold brew bottle 500ml",
        nameKm: "កាហ្វេត្រជាក់ដប ៥០០មល",
        description:
          "18-hour slow-steeped Mondulkiri arabica, bottled fresh every morning.",
        fulfillmentType: "physical",
        active: true,
        imageLabel: "Cold brew",
      },
      {
        id: PROD_MATCHA,
        storeId: STORE_ID,
        categoryId: CAT_TEA,
        name: "Uji oat matcha",
        nameKm: "ម៉ាត់ឆាទឹកដោះគោស្រូវសាលី",
        description:
          "Ceremonial Uji matcha whisked to order with creamy oat milk.",
        fulfillmentType: "physical",
        active: true,
        imageLabel: "Matcha",
      },
      {
        id: PROD_BEANS,
        storeId: STORE_ID,
        categoryId: CAT_BEANS,
        name: "Mondulkiri house roast 250g",
        nameKm: "គ្រាប់កាហ្វេមណ្ឌលគិរី ២៥០ក្រាម",
        description:
          "Medium roast with dark chocolate and roasted hazelnut notes.",
        fulfillmentType: "physical",
        active: true,
        imageLabel: "House beans",
      },
      {
        id: PROD_CROISSANT,
        storeId: STORE_ID,
        categoryId: CAT_PASTRY,
        name: "Butter croissant",
        nameKm: "នំក្រូសង់ប័រ",
        description:
          "Flaky French-butter laminated pastry baked every morning at 6 AM.",
        fulfillmentType: "physical",
        active: true,
        imageLabel: "Croissant",
      },
      {
        id: PROD_CAKE,
        storeId: STORE_ID,
        categoryId: CAT_PASTRY,
        name: "Palm sugar pound cake",
        nameKm: "នំខេកស្ករត្នោត",
        description:
          "Moist loaf slice glazed with toasted sesame and Kampong Speu palm caramel.",
        fulfillmentType: "physical",
        active: true,
        imageLabel: "Pound cake",
      },
      {
        id: PROD_GIFT,
        storeId: STORE_ID,
        categoryId: CAT_BEANS,
        name: "Roast club e-gift card",
        nameKm: "កាតអំណោយក្លឹបកាហ្វេ",
        description: "A single-use digital code for one bag of house roast.",
        fulfillmentType: "digital_key",
        active: true,
        imageLabel: "Gift card",
      },
      {
        id: PROD_WORKSHOP,
        storeId: STORE_ID,
        categoryId: null,
        name: "Latte art workshop seat",
        nameKm: "វគ្គសិល្បៈឡាតេ",
        description: "A two-hour Saturday seat at the BKK1 bar.",
        fulfillmentType: "service",
        active: true,
        imageLabel: "Workshop",
      },
    ])
    const variant = (
      id: string,
      productId: string,
      title: string,
      sku: string,
      priceMinor: number,
      stockQty: number,
      lowStockThreshold: number
    ) => ({
      id,
      storeId: STORE_ID,
      productId,
      title,
      sku,
      priceMinor,
      currency: "USD" as const,
      stockQty,
      reservedQty: 0,
      lowStockThreshold,
    })
    await tx
      .insert(productVariants)
      .values([
        variant(VAR_LATTE_REG, PROD_LATTE, "Regular", "RC-LAT-REG", 250, 5, 5),
        variant(VAR_LATTE_LRG, PROD_LATTE, "Large", "RC-LAT-LRG", 325, 22, 5),
        variant(VAR_COLD, PROD_COLD, "500ml bottle", "RC-CB-500", 400, 0, 4),
        variant(
          VAR_MATCHA_REG,
          PROD_MATCHA,
          "Regular",
          "RC-MAT-REG",
          300,
          18,
          5
        ),
        variant(VAR_MATCHA_LRG, PROD_MATCHA, "Large", "RC-MAT-LRG", 375, 4, 5),
        variant(
          VAR_BEANS_WHL,
          PROD_BEANS,
          "Whole bean",
          "RC-BN-WHL",
          850,
          14,
          5
        ),
        variant(
          VAR_BEANS_ESP,
          PROD_BEANS,
          "Espresso grind",
          "RC-BN-ESP",
          850,
          3,
          5
        ),
        variant(
          VAR_CROISSANT,
          PROD_CROISSANT,
          "Single",
          "RC-CRS-01",
          225,
          16,
          6
        ),
        variant(VAR_CAKE, PROD_CAKE, "Slice", "RC-CAK-01", 275, 11, 4),
        variant(VAR_GIFT, PROD_GIFT, "Digital code", "RC-GIFT-01", 850, 3, 1),
        variant(
          VAR_WORKSHOP,
          PROD_WORKSHOP,
          "Saturday seat",
          "RC-WS-SAT",
          1800,
          12,
          2
        ),
      ])
    const testKeys = ["RC-GIFT-TEST-001", "RC-GIFT-TEST-002", "RC-GIFT-TEST-003"]
    await tx.insert(digitalStockItems).values(
      testKeys.map((key) => ({
        storeId: STORE_ID,
        variantId: VAR_GIFT,
        payloadEncrypted: encryptSecret(key),
        status: "available" as const,
      }))
    )
    await tx.insert(customers).values({
      id: CUSTOMER_ID,
      storeId: STORE_ID,
      firstName: "Vanna",
      lastName: "Sok",
      languageCode: "km",
    })
    await tx.insert(channelContacts).values({
      id: CHANNEL_CONTACT_ID,
      storeId: STORE_ID,
      connectionId: CHANNEL_CONN_ID,
      customerId: CUSTOMER_ID,
      externalUserId: "900000001",
      displayName: "Vanna Sok",
      username: "vanna_kh",
      locale: "km",
    })
    await tx.insert(customerWallets).values({
      id: WALLET_ID,
      storeId: STORE_ID,
      customerId: CUSTOMER_ID,
      currency: "USD",
      balanceMinor: 2500,
    })
    await tx.insert(walletTransactions).values({
      id: WALLET_TX_ID,
      storeId: STORE_ID,
      walletId: WALLET_ID,
      customerId: CUSTOMER_ID,
      type: "topup",
      amountMinor: 2500,
      balanceAfterMinor: 2500,
      currency: "USD",
      dedupeKey: "seed:initial_wallet_topup",
      note: "Seed opening balance",
    })
  })
  console.log("Seeded HangBong demo data")
} else {
  console.log("Seed already present; left existing rows in place")
}

await applyAuditTrigger()
console.log(`super admin: ${adminEmail}`)
console.log(`owner: ${ownerEmail}`)
console.log(`store slug: roastco`)
console.log(`store id: ${STORE_ID}`)
console.log(`webhook secret: ${webhookSecret}`)
await closeDb()
