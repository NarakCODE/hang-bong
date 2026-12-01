import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import {
  DEFAULT_TOAST_DURATION,
  toast,
  Toaster,
} from "@workspace/ui/components/ui/toast"
import { AppToaster } from "@/components/app-toaster"
import { ThemeProvider } from "@/components/theme-provider"

test("AppToaster renders Sonner viewport and toast API handles legacy, progress, and Sonner calls", () => {
  const html = renderToStaticMarkup(
    React.createElement(ThemeProvider, null, React.createElement(AppToaster))
  )
  assert.match(html, /aria-label="Notifications/)
  assert.match(
    renderToStaticMarkup(React.createElement(Toaster)),
    /aria-label="Notifications/
  )
  assert.equal(DEFAULT_TOAST_DURATION, 3500)

  const legacyId = toast({ heading: "Saved", description: "Store updated" })
  const successId = toast.success("Published")
  const progressId = toast.progress({
    heading: "Uploading",
    description: "1 of 2",
    progress: 50,
  })
  assert.ok(legacyId)
  assert.ok(successId)
  assert.ok(progressId)

  toast.updateProgress(progressId, 100, "Done")
  toast.dismiss(progressId)
  toast.dismiss()
})
