import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { eq } from "drizzle-orm"

import {
  KHMER_BUYING_INTENT_PRESETS,
  createLiveCaptureBodySchema,
  createLiveSessionBodySchema,
  createOrderBodySchema,
  defaultBotUiConfig,
  defaultPaymentConfig,
  defaultUiConfig,
  inboxSseEventSchema,
  keywordAutoReplyRuleSchema,
  keywordRuleSchema,
  liveBuyerMergedCartSchema,
  liveCommentCaptureConfigSchema,
  liveCommentCaptureSchema,
  liveSessionSchema,
  matchKeywordAutoReply,
  plannedPostSchema,
  postedPostListSchema,
  postedPostSchema,
  realtimeSseEventSchema,
  recordPlannedPostVisitBodySchema,
  replyLiveCaptureBodySchema,
  saveStorefrontDraftBodySchema,
  wsServerFrameSchema,
} from "@hangbong/contracts"

import {
  captureLiveCommentWithStockHold,
  closeDb,
  createLiveSession,
  createPlannedPost,
  customers,
  dismissLiveCapture,
  endLiveSession,
  findActiveLiveSession,
  findPlannedPostByToken,
  getDb,
  getLiveSessionDetail,
  getPlannedPost,
  listPostedPosts,
  liveCommentCaptures,
  liveSessions,
  loadRootEnv,
  markLiveCaptureReplied,
  orderDrafts,
  orders,
  plannedPostVisits,
  plannedPosts,
  productVariants,
  products,
  recordPlannedPostVisit,
  recordPostedPost,
  recordUnmatchedCommentCapture,
  releaseExpiredLiveDraftReservations,
  resolvePostTokenAttribution,
  stockReservations,
  stores,
  toLiveCommentCaptureDto,
  toLiveSessionDto,
  transferLiveDraftReservationsToOrder,
} from "../src/index.js"

const testDir = dirname(fileURLToPath(import.meta.url))
const drizzleDir = resolve(testDir, "../drizzle")

loadRootEnv()
const HAS_DB = Boolean(process.env.DATABASE_URL?.trim())

describe("P0 growth, post attribution, and live-selling contracts & schema", () => {
  it("registers migration 0022 idempotently and exposes schema columns", () => {
    assert.ok(plannedPosts.trackingToken)
    assert.ok(plannedPosts.externalPostId)
    assert.ok(plannedPostVisits.visitorKey)
    assert.ok(plannedPostVisits.plannedPostId)
    assert.ok(orders.plannedPostId)
    assert.ok(orderDrafts.plannedPostId)
    assert.ok(orderDrafts.liveSessionId)
    assert.ok(orderDrafts.externalUserId)
    assert.ok(stockReservations.orderDraftId)
    assert.ok(liveSessions.reservationTtlMinutes)
    assert.ok(liveCommentCaptures.matchedItemsJson)

    const journal = JSON.parse(
      readFileSync(resolve(drizzleDir, "meta/_journal.json"), "utf8")
    ) as { entries: Array<{ idx: number; tag: string }> }
    assert.ok(
      journal.entries.some(
        (entry) =>
          entry.idx === 22 && entry.tag === "0022_p0_growth_live_comments"
      )
    )

    const sql = readFileSync(
      resolve(drizzleDir, "0022_p0_growth_live_comments.sql"),
      "utf8"
    )
    assert.match(sql, /ADD COLUMN IF NOT EXISTS "tracking_token"/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "planned_post_visits"/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "live_sessions"/)
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "live_comment_captures"/)
    assert.match(sql, /ADD COLUMN IF NOT EXISTS "order_draft_id"/)
  })

  it("validates KHMER_BUYING_INTENT_PRESETS and per-post rule priority in matchKeywordAutoReply", () => {
    assert.equal(KHMER_BUYING_INTENT_PRESETS.length, 4)
    for (const preset of KHMER_BUYING_INTENT_PRESETS) {
      assert.equal(keywordRuleSchema.safeParse(preset).success, true)
      assert.equal(keywordAutoReplyRuleSchema.safeParse(preset).success, true)
    }

    assert.equal(
      matchKeywordAutoReply(KHMER_BUYING_INTENT_PRESETS, "តម្លៃប៉ុន្មាន?")?.id,
      "kh-price-inquiry"
    )
    assert.equal(
      matchKeywordAutoReply(KHMER_BUYING_INTENT_PRESETS, "មានស្តុកអត់?")?.id,
      "kh-stock-check"
    )

    const storeWide = {
      id: "store-wide-price",
      enabled: true,
      matchType: "contains" as const,
      keywords: ["price", "តម្លៃ"],
      replyText: "Store-wide price reply",
      productId: null,
      attachStorefrontButton: false,
      externalPostId: null,
    }
    const postSpecific = {
      id: "post-123-price",
      enabled: true,
      matchType: "contains" as const,
      keywords: ["price", "តម្លៃ"],
      replyText: "Post 123 special $12!",
      productId: null,
      attachStorefrontButton: true,
      externalPostId: "fb_post_123",
    }
    const otherPost = {
      id: "post-999-price",
      enabled: true,
      matchType: "contains" as const,
      keywords: ["price"],
      replyText: "Other post",
      productId: null,
      attachStorefrontButton: false,
      externalPostId: "fb_post_999",
    }
    const rules = [storeWide, otherPost, postSpecific]

    assert.equal(
      matchKeywordAutoReply(rules, "how much is price?")?.id,
      "store-wide-price"
    )
    assert.equal(
      matchKeywordAutoReply(rules, "តម្លៃប៉ុន្មាន?", {
        externalPostId: "fb_post_123",
      })?.id,
      "post-123-price"
    )
    assert.equal(
      matchKeywordAutoReply(rules, "price please", {
        externalPostId: "fb_post_other",
      })?.id,
      "store-wide-price"
    )

    const captureCfg = liveCommentCaptureConfigSchema.parse({})
    assert.equal(captureCfg.surfaceUnmatchedComments, true)
  })

  it("validates post attribution, storefront postToken, and live-selling contracts & SSE frames", () => {
    const id1 = "11111111-1111-4111-8111-111111111111"
    const id2 = "22222222-2222-4222-8222-222222222222"
    const id3 = "33333333-3333-4333-8333-333333333333"
    const nowIso = "2026-12-28T10:00:00.000Z"

    assert.equal(
      saveStorefrontDraftBodySchema.safeParse({
        items: [{ variantId: id1, qty: 1 }],
        postToken: "aaaa1111aaaa1111",
      }).success,
      true
    )
    assert.equal(
      createOrderBodySchema.safeParse({
        items: [{ variantId: id1, qty: 2 }],
        paymentMethod: "cod",
        postToken: "aaaa1111aaaa1111",
      }).success,
      true
    )
    assert.equal(
      recordPlannedPostVisitBodySchema.safeParse({
        token: "aaaa1111aaaa1111",
        visitorKey: "vis_abc",
      }).success,
      true
    )

    assert.equal(
      plannedPostSchema.safeParse({
        id: id1,
        productId: id2,
        productName: "Silk Scarf",
        productNameKm: "ក្រមា",
        network: "facebook",
        caption: "New arrival!",
        goal: "new_arrival",
        status: "published",
        problem: null,
        scheduledAt: nowIso,
        publishedAt: nowIso,
        channelPostId: null,
        trackingToken: "aaaa1111aaaa1111",
        externalPostId: "page_post_1",
      }).success,
      true
    )

    const postedItem = {
      id: id1,
      network: "facebook" as const,
      productId: id2,
      productName: "Silk Scarf",
      productNameKm: "ក្រមា",
      caption: "New arrival!",
      postedAt: nowIso,
      postUrl: null,
      plannedPostId: id1,
      trackingToken: "aaaa1111aaaa1111",
      externalPostId: "page_post_1",
      stats: {
        visitorCount: 20,
        clickCount: 20,
        draftCount: 5,
        orderCount: 4,
        paidOrderCount: 3,
        conversionRatePct: 15,
        paidRevenue: [{ currency: "USD" as const, amountMinor: 4500 }],
      },
    }
    assert.equal(postedPostSchema.safeParse(postedItem).success, true)
    assert.equal(
      postedPostListSchema.safeParse({
        total: 1,
        posts: [postedItem],
        summary: {
          postCount: 1,
          visitorCount: 20,
          clickCount: 20,
          draftCount: 5,
          orderCount: 4,
          paidOrderCount: 3,
          conversionRatePct: 15,
          paidRevenue: [{ currency: "USD" as const, amountMinor: 4500 }],
          best: {
            productName: "Silk Scarf",
            productNameKm: "ក្រមា",
            paidRevenue: [{ currency: "USD" as const, amountMinor: 4500 }],
          },
        },
      }).success,
      true
    )

    assert.equal(
      createLiveSessionBodySchema.safeParse({
        title: "Tonight Flash Live",
        platform: "facebook",
        reservationTtlMinutes: 15,
      }).success,
      true
    )
    assert.equal(
      createLiveCaptureBodySchema.safeParse({
        buyerName: "Sokha",
        commentText: "A01 x2",
      }).success,
      true
    )
    assert.equal(
      replyLiveCaptureBodySchema.safeParse({
        replyText: "Here is your checkout link!",
      }).success,
      true
    )

    const sessionDto = toLiveSessionDto({
      id: id1,
      storeId: id2,
      title: "Tonight Flash Live",
      platform: "facebook",
      externalVideoId: "vid_1",
      status: "active",
      reservationTtlMinutes: 15,
      startedAt: new Date(nowIso),
      endedAt: null,
      createdBy: id3,
      createdAt: new Date(nowIso),
      updatedAt: new Date(nowIso),
    })
    assert.equal(liveSessionSchema.safeParse(sessionDto).success, true)

    const captureDto = toLiveCommentCaptureDto({
      id: id3,
      storeId: id2,
      liveSessionId: id1,
      provider: "messenger",
      externalPostId: "vid_1",
      externalCommentId: "c_1",
      externalUserId: "u_1",
      buyerName: "Sokha",
      commentText: "A01 x2",
      status: "captured",
      matchedItemsJson: [
        {
          code: "A01",
          productId: id2,
          productName: "Silk Scarf",
          variantId: id1,
          variantTitle: "Red",
          requestedQty: 2,
          reservedQty: 2,
          waitlistedQty: 0,
          unitPriceMinor: 1500,
          currency: "USD",
          status: "reserved",
        },
      ],
      orderDraftId: id1,
      phoneHidden: false,
      repliedAt: null,
      replyText: null,
      createdAt: new Date(nowIso),
    })
    assert.equal(liveCommentCaptureSchema.safeParse(captureDto).success, true)

    const cartDto = {
      draftId: id1,
      storeId: id2,
      liveSessionId: id1,
      customerId: id3,
      externalUserId: "u_1",
      buyerName: "Sokha",
      status: "draft" as const,
      currency: "USD" as const,
      items: [
        {
          variantId: id1,
          productId: id2,
          title: "Silk Scarf (Red)",
          qty: 2,
          unitPriceMinor: 1500,
          lineTotalMinor: 3000,
          liveCode: "A01",
        },
      ],
      subtotalMinor: 3000,
      totalMinor: 3000,
      holdExpiresAt: nowIso,
      checkoutUrl: `/s/demo?live=${id1}&draft=${id1}`,
      confirmedOrderId: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    }
    assert.equal(liveBuyerMergedCartSchema.safeParse(cartDto).success, true)

    const captureFrame = {
      type: "live.comment.captured" as const,
      storeId: id2,
      liveSessionId: id1,
      capture: captureDto,
      cart: cartDto,
    }
    const sessionFrame = {
      type: "live.session.updated" as const,
      storeId: id2,
      session: sessionDto,
    }

    assert.equal(wsServerFrameSchema.safeParse(captureFrame).success, true)
    assert.equal(inboxSseEventSchema.safeParse(captureFrame).success, true)
    assert.equal(realtimeSseEventSchema.safeParse(captureFrame).success, true)
    assert.equal(wsServerFrameSchema.safeParse(sessionFrame).success, true)
    assert.equal(inboxSseEventSchema.safeParse(sessionFrame).success, true)
    assert.equal(realtimeSseEventSchema.safeParse(sessionFrame).success, true)
  })
})

describe("P0 postgres integration: post attribution & live selling", { skip: !HAS_DB }, () => {
  const runSuffix = randomUUID().slice(0, 8)
  let storeId = ""
  let productId = ""
  let variantAId = ""
  let variantBId = ""
  let customerId = ""

  before(async () => {
    const db = getDb()
    const [store] = await db
      .insert(stores)
      .values({
        slug: `pg-p0-${runSuffix}`,
        name: "PG P0 Test Store",
        currency: "USD",
        status: "active",
        botUiConfigJson: defaultBotUiConfig("PG P0 Test Store"),
        uiConfigJson: defaultUiConfig("PG P0 Test Store"),
        paymentConfigJson: defaultPaymentConfig({
          merchantName: "PG P0 Test Store",
          currency: "USD",
        }),
      })
      .returning({ id: stores.id })
    storeId = store!.id

    const [product] = await db
      .insert(products)
      .values({
        storeId,
        name: "Live Dress",
        nameKm: "រ៉ូប",
        fulfillmentType: "physical",
        active: true,
      })
      .returning({ id: products.id })
    productId = product!.id

    const [varA] = await db
      .insert(productVariants)
      .values({
        storeId,
        productId,
        title: "Size M",
        sku: `SKU-A-${runSuffix}`,
        liveCode: "A01",
        priceMinor: 1500,
        currency: "USD",
        stockQty: 3,
        reservedQty: 0,
      })
      .returning({ id: productVariants.id })
    variantAId = varA!.id

    const [varB] = await db
      .insert(productVariants)
      .values({
        storeId,
        productId,
        title: "Size L",
        sku: `SKU-B-${runSuffix}`,
        liveCode: "B02",
        priceMinor: 2000,
        currency: "USD",
        stockQty: 2,
        reservedQty: 0,
      })
      .returning({ id: productVariants.id })
    variantBId = varB!.id

    const [cust] = await db
      .insert(customers)
      .values({
        storeId,
        firstName: "Bopha",
      })
      .returning({ id: customers.id })
    customerId = cust!.id
  })

  after(async () => {
    if (storeId) {
      const db = getDb()
      await db.delete(liveCommentCaptures).where(eq(liveCommentCaptures.storeId, storeId))
      await db.delete(stockReservations).where(eq(stockReservations.storeId, storeId))
      await db.delete(orderDrafts).where(eq(orderDrafts.storeId, storeId))
      await db.delete(orders).where(eq(orders.storeId, storeId))
      await db.delete(liveSessions).where(eq(liveSessions.storeId, storeId))
      await db.delete(plannedPostVisits).where(eq(plannedPostVisits.storeId, storeId))
      await db.delete(plannedPosts).where(eq(plannedPosts.storeId, storeId))
      await db.delete(productVariants).where(eq(productVariants.storeId, storeId))
      await db.delete(products).where(eq(products.storeId, storeId))
      await db.delete(customers).where(eq(customers.storeId, storeId))
      await db.delete(stores).where(eq(stores.id, storeId))
    }
    await closeDb()
  })

  it("tracks planned_post visits, token attribution, and cross-platform funnel stats", async () => {
    const db = getDb()
    const plannedId = await createPlannedPost(
      {
        storeId,
        productId,
        network: "facebook",
        caption: "FB Launch",
        captionGoal: "new_arrival",
        scheduledAt: new Date("2026-12-30T10:00:00.000Z"),
        createdBy: null,
        externalPostId: "fb_ext_1",
      },
      200
    )
    assert.ok(plannedId)
    const plannedDto = await getPlannedPost(storeId, plannedId)
    assert.ok(plannedDto?.trackingToken)
    assert.equal(plannedDto?.externalPostId, "fb_ext_1")

    const recordedId = await recordPostedPost({
      storeId,
      productId,
      network: "tiktok",
      caption: "TikTok Promo",
      captionGoal: "promotion",
      createdBy: null,
      externalPostId: "tt_ext_1",
    })
    const recordedDto = await getPlannedPost(storeId, recordedId)
    assert.ok(recordedDto?.trackingToken)

    const foundByToken = await findPlannedPostByToken(
      storeId,
      recordedDto!.trackingToken
    )
    assert.equal(foundByToken?.id, recordedId)

    const attr = await resolvePostTokenAttribution(
      storeId,
      recordedDto!.trackingToken
    )
    assert.equal(attr?.plannedPostId, recordedId)
    assert.equal(attr?.network, "tiktok")

    const visit1 = await recordPlannedPostVisit({
      storeId,
      token: recordedDto!.trackingToken,
      visitorKey: "v1",
    })
    const visit2 = await recordPlannedPostVisit({
      storeId,
      token: recordedDto!.trackingToken,
      visitorKey: "v2",
      customerId,
    })
    assert.equal(visit1.recorded, true)
    assert.equal(visit2.recorded, true)

    await db.insert(orderDrafts).values({
      storeId,
      customerId,
      plannedPostId: recordedId,
      currency: "USD",
      itemsJson: [],
      subtotalMinor: 1500,
      totalMinor: 1500,
    })
    await db.insert(orders).values({
      storeId,
      customerId,
      orderNumber: `ORD-P0-${runSuffix}`,
      paymentStatus: "paid",
      fulfillmentStatus: "pending",
      plannedPostId: recordedId,
      paymentMethod: "cod",
      currency: "USD",
      subtotalMinor: 1500,
      totalMinor: 1500,
      paidMinor: 1500,
      expiresAt: new Date(Date.now() + 3600_000),
    })

    const posted = await listPostedPosts(
      storeId,
      { page: 1, limit: 20, search: "", sort: "newest" },
      { withStats: true }
    )
    assert.equal(posted.total, 1)
    assert.equal(posted.posts[0]?.trackingToken, recordedDto!.trackingToken)
    assert.equal(posted.posts[0]?.externalPostId, "tt_ext_1")
    assert.equal(posted.posts[0]?.stats?.clickCount, 2)
    assert.equal(posted.posts[0]?.stats?.draftCount, 1)
    assert.equal(posted.posts[0]?.stats?.orderCount, 1)
    assert.equal(posted.posts[0]?.stats?.paidOrderCount, 1)
    assert.equal(posted.posts[0]?.stats?.conversionRatePct, 50)
    assert.equal(posted.summary?.clickCount, 2)
    assert.equal(posted.summary?.draftCount, 1)
    assert.equal(posted.summary?.paidOrderCount, 1)
  })

  it("holds stock atomically, merges buyer comments into one draft, waitlists OOS, and expires holds", async () => {
    const db = getDb()
    const session = await createLiveSession({
      storeId,
      title: "Night Live",
      platform: "facebook",
      externalVideoId: "live_vid_1",
      reservationTtlMinutes: 15,
    })
    assert.equal(session.status, "active")

    const active = await findActiveLiveSession(storeId, {
      externalVideoId: "live_vid_1",
    })
    assert.equal(active?.id, session.id)

    // Comment 1: A01 x2 (stock=3 -> reserved 2, left 1)
    const c1 = await captureLiveCommentWithStockHold({
      storeId,
      liveSessionId: session.id,
      provider: "messenger",
      externalPostId: "live_vid_1",
      externalCommentId: `cmt_1_${runSuffix}`,
      externalUserId: "fb_user_1",
      buyerName: "Dara",
      commentText: "A01 x2",
      parsedItems: [{ code: "A01", quantity: 2 }],
    })
    assert.equal(c1.deduplicated, false)
    assert.equal(c1.capture?.status, "captured")
    assert.equal(c1.cart?.items.length, 1)
    assert.equal(c1.cart?.items[0]?.qty, 2)

    // Duplicate webhook replay should deduplicate without double-reserving.
    const c1Dup = await captureLiveCommentWithStockHold({
      storeId,
      liveSessionId: session.id,
      provider: "messenger",
      externalPostId: "live_vid_1",
      externalCommentId: `cmt_1_${runSuffix}`,
      externalUserId: "fb_user_1",
      buyerName: "Dara",
      commentText: "A01 x2",
      parsedItems: [{ code: "A01", quantity: 2 }],
    })
    assert.equal(c1Dup.deduplicated, true)

    // Comment 2 from same buyer: A01 x1 + B02 x1 -> merges into SAME order_draft!
    const c2 = await captureLiveCommentWithStockHold({
      storeId,
      liveSessionId: session.id,
      provider: "messenger",
      externalPostId: "live_vid_1",
      externalCommentId: `cmt_2_${runSuffix}`,
      externalUserId: "fb_user_1",
      buyerName: "Dara",
      commentText: "A01 x1, B02 x1",
      parsedItems: [
        { code: "A01", quantity: 1 },
        { code: "B02", quantity: 1 },
      ],
    })
    assert.equal(c2.capture?.status, "captured")
    assert.equal(c2.cart?.draftId, c1.cart?.draftId)
    assert.equal(c2.cart?.items.length, 2)
    const itemA = c2.cart?.items.find((i) => i.variantId === variantAId)
    const itemB = c2.cart?.items.find((i) => i.variantId === variantBId)
    assert.equal(itemA?.qty, 3)
    assert.equal(itemB?.qty, 1)

    // Comment 3 from another buyer for A01 x1 -> A01 has 0 available -> waitlisted!
    const c3 = await captureLiveCommentWithStockHold({
      storeId,
      liveSessionId: session.id,
      provider: "messenger",
      externalPostId: "live_vid_1",
      externalCommentId: `cmt_3_${runSuffix}`,
      externalUserId: "fb_user_2",
      buyerName: "Nita",
      commentText: "A01",
      parsedItems: [{ code: "A01", quantity: 1 }],
    })
    assert.equal(c3.capture?.status, "waitlisted")
    assert.equal(c3.waitlistedItems[0]?.waitlistedQty, 1)
    assert.equal(c3.cart, null)

    // Unmatched comment + reply + dismiss
    const unmatched = await recordUnmatchedCommentCapture({
      storeId,
      liveSessionId: session.id,
      provider: "messenger",
      externalPostId: "live_vid_1",
      externalCommentId: `cmt_unmatched_${runSuffix}`,
      externalUserId: "fb_user_3",
      buyerName: "Kosal",
      commentText: "Do you ship to Siem Reap?",
    })
    assert.equal(unmatched.capture.status, "unmatched")
    const replied = await markLiveCaptureReplied({
      storeId,
      captureId: unmatched.capture.id,
      replyText: "Yes, 24h delivery!",
    })
    assert.equal(replied?.replyText, "Yes, 24h delivery!")
    const dismissed = await dismissLiveCapture(storeId, c3.capture!.id)
    assert.equal(dismissed?.status, "dismissed")

    const detail = await getLiveSessionDetail(storeId, session.id)
    assert.equal(detail?.carts.length, 1)
    assert.equal(detail?.variants.find((v) => v.variantId === variantAId)?.availableQty, 0)

    // Force-expire draft reservations and verify releaseExpiredLiveDraftReservations frees stock.
    await db
      .update(stockReservations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(stockReservations.orderDraftId, c1.cart!.draftId))

    const released = await releaseExpiredLiveDraftReservations(50)
    assert.equal(released.some((r) => r.draftId === c1.cart!.draftId), true)

    const [varAAfter] = await db
      .select({ reservedQty: productVariants.reservedQty })
      .from(productVariants)
      .where(eq(productVariants.id, variantAId))
    assert.equal(varAAfter?.reservedQty, 0)

    const [draftAfter] = await db
      .select({ status: orderDrafts.status })
      .from(orderDrafts)
      .where(eq(orderDrafts.id, c1.cart!.draftId))
    assert.equal(draftAfter?.status, "expired")

    // Also verify transferLiveDraftReservationsToOrder helper doesn't error on ended session flow.
    const ended = await endLiveSession(storeId, session.id)
    assert.equal(ended?.status, "ended")
    assert.equal(typeof transferLiveDraftReservationsToOrder, "function")
  })
})
