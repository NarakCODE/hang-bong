import assert from "node:assert/strict"
import { describe, it } from "node:test"
import Fastify from "fastify"

import { ERROR_CODES } from "@hangbong/contracts"

import {
  isPrivateMediaKey,
  isRejectedPublicMediaKey,
  safeMediaKey,
} from "../../src/lib/media-pure.js"
import { isStoreInboxAttachmentKey } from "../../src/modules/inbox/handover-pure.js"

describe("inbox private media and store isolation", () => {
  it("identifies private media keys and rejects traversal", () => {
    assert.equal(isPrivateMediaKey("private/inbox/s1/a.jpg"), true)
    assert.equal(isPrivateMediaKey("/private/inbox/s1/a.jpg"), true)
    assert.equal(isPrivateMediaKey("private"), true)
    assert.equal(isPrivateMediaKey("stores/s1/products/p1.jpg"), false)
    assert.equal(isPrivateMediaKey("private/../stores/s1/p1.jpg"), false)
    assert.equal(safeMediaKey("private/inbox/s1/a.jpg"), "private/inbox/s1/a.jpg")
    assert.equal(safeMediaKey("/private/inbox/s1/a.jpg"), null)
  })

  it("rejects private and malformed keys on public /media/* lookup", () => {
    assert.equal(isRejectedPublicMediaKey("private/inbox/s1/a.jpg"), true)
    assert.equal(isRejectedPublicMediaKey("private%2Finbox%2Fs1%2Fa.jpg"), true)
    assert.equal(isRejectedPublicMediaKey("/private/inbox/s1/a.jpg"), true)
    assert.equal(isRejectedPublicMediaKey("stores/s1/private/a.jpg"), true)
    assert.equal(isRejectedPublicMediaKey("stores/../private/a.jpg"), true)
    assert.equal(isRejectedPublicMediaKey("%E0%A4%A"), true)
    assert.equal(isRejectedPublicMediaKey("stores/s1/products/p1.jpg"), false)
  })

  it("returns 404 NOT_FOUND on GET /media/private/* even when storage has the object", async () => {
    const app = Fastify()
    let readCalled = false
    app.get("/media/*", async (request, reply) => {
      const key = (request.params as { "*": string })["*"]
      if (isRejectedPublicMediaKey(key)) {
        return reply.code(404).send({
          error: {
            code: ERROR_CODES.NOT_FOUND,
            message: "Media not found",
            details: null,
            requestId: request.id,
          },
        })
      }
      readCalled = true
      return reply.type("image/jpeg").send(Buffer.from("public-bytes"))
    })

    const privateRes = await app.inject({
      method: "GET",
      url: "/media/private/inbox/11111111-1111-4111-8111-111111111111/secret.jpg",
    })
    assert.equal(privateRes.statusCode, 404)
    assert.equal(privateRes.json().error.code, ERROR_CODES.NOT_FOUND)
    assert.equal(readCalled, false)

    const encodedRes = await app.inject({
      method: "GET",
      url: "/media/private%2Finbox%2F11111111-1111-4111-8111-111111111111%2Fsecret.jpg",
    })
    assert.equal(encodedRes.statusCode, 404)
    assert.equal(readCalled, false)

    const publicRes = await app.inject({
      method: "GET",
      url: "/media/stores/11111111-1111-4111-8111-111111111111/products/p1.jpg",
    })
    assert.equal(publicRes.statusCode, 200)
    assert.equal(readCalled, true)

    await app.close()
  })

  it("enforces store-scoped private inbox attachment object keys", () => {
    const storeA = "11111111-1111-4111-8111-111111111111"
    const storeB = "22222222-2222-4222-8222-222222222222"

    assert.equal(
      isStoreInboxAttachmentKey(storeA, `private/inbox/${storeA}/att-1.jpg`),
      true
    )
    assert.equal(
      isStoreInboxAttachmentKey(storeA, `private/inbox/${storeB}/att-1.jpg`),
      false
    )
    assert.equal(
      isStoreInboxAttachmentKey(storeA, `stores/${storeA}/products/att-1.jpg`),
      false
    )
    assert.equal(
      isStoreInboxAttachmentKey(
        storeA,
        `private/inbox/${storeA}/../${storeB}/att-1.jpg`
      ),
      false
    )
  })
})
