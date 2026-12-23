import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { AppToaster } from "@/components/app-toaster"
import { toast } from "@/lib/toast"

test("AppToaster renders nothing on the server and toast calls return ids", () => {
  assert.equal(renderToStaticMarkup(React.createElement(AppToaster)), "")

  const ids = [
    toast("Saved", { description: "Store updated" }),
    toast.success("Published"),
    toast.error("Upload failed", { duration: 0 }),
    toast.info("Copied", { id: "copied" }),
    toast.warning("Check the price", {
      action: { label: "View", onClick: () => undefined },
    }),
  ]
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(ids[3], "copied")

  toast.dismiss(ids[0])
  toast.dismiss()
})
