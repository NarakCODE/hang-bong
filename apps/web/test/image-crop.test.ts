import assert from "node:assert/strict"
import test from "node:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

import { ImageCropperDialog } from "@/components/ui/image-cropper-dialog"
import {
  applyRubberBand,
  clampCropOffset,
  computeCropCoverMetrics,
  computeCropOutputDimensions,
  computeCropViewportSize,
  getRotatedDimensions,
  normalizeCropRotation,
  zoomCropOffsetAroundPoint,
} from "@/lib/image-crop"

test("image-crop geometry covers viewport cleanly across rotations and zoom", () => {
  assert.equal(normalizeCropRotation(-90), 270)
  assert.equal(normalizeCropRotation(450), 90)
  assert.deepEqual(getRotatedDimensions(1200, 800, 90), {
    width: 800,
    height: 1200,
  })

  const box = computeCropViewportSize(440, 320, 1, 24)
  assert.deepEqual(box, { width: 272, height: 272 })

  const metrics = computeCropCoverMetrics({
    naturalWidth: 1000,
    naturalHeight: 500,
    rotation: 0,
    cropWidth: 272,
    cropHeight: 272,
    zoom: 1,
  })
  assert.ok(Math.abs(metrics.displayHeight - 272) < 1e-6)
  assert.ok(Math.abs(metrics.displayWidth - 544) < 1e-6)
  assert.deepEqual(metrics.bounds, { maxX: 136, maxY: 0 })

  assert.deepEqual(
    clampCropOffset({ x: 300, y: -50 }, metrics.bounds),
    { x: 136, y: 0 }
  )
  assert.equal(applyRubberBand(236, -136, 136, 0.25), 161)

  const zoomed = zoomCropOffsetAroundPoint({
    offset: { x: 0, y: 0 },
    point: { x: 50, y: -25 },
    prevScale: metrics.scale,
    nextScale: metrics.scale * 2,
    nextBounds: { maxX: 408, maxY: 136 },
  })
  assert.deepEqual(zoomed, { x: -50, y: 25 })

  const outDims = computeCropOutputDimensions({
    cropWidth: 272,
    cropHeight: 272,
    scale: 0.136,
    maxOutputDimension: 1200,
  })
  assert.deepEqual(outDims, { width: 1200, height: 1200 })
})

test("ImageCropperDialog SSR renders cleanly without layout/style errors", () => {
  const closedHtml = renderToStaticMarkup(
    React.createElement(ImageCropperDialog, {
      open: false,
      onOpenChange: () => {},
      file: null,
      onConfirm: () => {},
    })
  )
  assert.equal(closedHtml, "")
})
