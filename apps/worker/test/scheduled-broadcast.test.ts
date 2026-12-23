import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { buildScheduledBroadcastJobs } from "../src/scheduled-broadcast-pure.js"

const broadcast = {
  id: "b1",
  storeId: "s1",
  messageText: "Hi {{first_name}}, new stock. See you, {{first_name}}!",
  photoUrl: null,
  attachmentObjectKey: null,
  ctaLabel: null,
  ctaUrl: null,
}

describe("scheduled broadcast messages", () => {
  it("uses each customer's own name, and 'there' without one", () => {
    const jobs = buildScheduledBroadcastJobs(broadcast, [
      { id: "r1", externalUserId: "101", firstName: " Sokha " },
      { id: "r2", externalUserId: "102", firstName: null },
      { id: "r3", externalUserId: "103", firstName: "  " },
      { id: "r4", externalUserId: "104", firstName: "$& Dara" },
      { id: "r5", externalUserId: "not-a-chat", firstName: "Bopha" },
    ])
    assert.deepEqual(
      jobs.map((job) => [job.broadcastRecipientId, job.chatId, job.text]),
      [
        ["r1", 101, "Hi Sokha, new stock. See you, Sokha!"],
        ["r2", 102, "Hi there, new stock. See you, there!"],
        ["r3", 103, "Hi there, new stock. See you, there!"],
        ["r4", 104, "Hi $& Dara, new stock. See you, $& Dara!"],
      ]
    )
    assert.equal(jobs[0]?.kind, "text")
  })

  it("escapes names when a button makes the message HTML, and keeps the photo", () => {
    const [job] = buildScheduledBroadcastJobs(
      {
        ...broadcast,
        messageText: "Hi {{first_name}}",
        photoUrl: "https://example.com/a.jpg",
        attachmentObjectKey: "stores/s1/broadcasts/a.jpg",
        ctaLabel: " Open shop ",
        ctaUrl: "https://t.me/roast_bot",
      },
      [{ id: "r1", externalUserId: "101", firstName: "<b>Sokha</b>" }]
    )
    assert.equal(job?.text, "Hi &lt;b&gt;Sokha&lt;/b&gt;")
    assert.equal(job?.kind, "photo")
    assert.equal(job?.attachmentObjectKey, "stores/s1/broadcasts/a.jpg")
    assert.equal(job?.photoUrl, undefined)
    assert.deepEqual(job?.replyUrlButtons, [
      { text: "Open shop", url: "https://t.me/roast_bot" },
    ])
  })
})
