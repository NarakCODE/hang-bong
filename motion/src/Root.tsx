import {
  type CalculateMetadataFunction,
  Composition,
  Folder,
  Still,
} from "remotion"
import { timelineErrors } from "./checks.ts"
import { ContactSheet, contactSheetSchema, sheetSize } from "./ContactSheet.tsx"
import { DURATION, FPS, HEIGHT, WIDTH } from "./geometry.ts"
import { PLACEHOLDER, PlaceholderRecording } from "./PlaceholderRecording.tsx"
import { ProductDemo } from "./ProductDemo.tsx"
import { type ProductDemoProps, productDemoSchema } from "./schema.ts"
import { TELEGRAM_ORDER_FRAMES, TelegramOrder } from "./TelegramOrder.tsx"
import { waitForFonts } from "./theme.ts"

const checkDemo: CalculateMetadataFunction<ProductDemoProps> = async ({
  props,
}) => {
  const errors = timelineErrors(props)
  if (errors.length > 0) {
    throw new Error(`ProductDemo: ${errors.join("; ")}`)
  }
  // Captions are measured, so the fonts must be ready first.
  await waitForFonts()
  return {}
}

export const Root = () => (
  <>
    <Composition
      id="ProductDemo"
      component={ProductDemo}
      schema={productDemoSchema}
      calculateMetadata={checkDemo}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      durationInFrames={DURATION}
      defaultProps={{
        source: "recordings/placeholder.mp4",
        sourceSize: { width: 1080, height: 2340 },
        sourceSeconds: 5.967,
        actionAt: 2.5,
        resultAt: 4,
        control: { x: 50, y: 63.3, width: 86.7, height: 6.85 },
        tapFrame: 60,
        zoomScale: 1.2,
        holdFrames: 60,
        cuts: [],
        transitionFrame: 96,
        anchor: null,
        resultView: { x: 50, y: 50, scale: 1 },
        resultArea: { x: 32, y: 19.5, width: 42, height: 16 },
        background: "ink" as const,
        clickSfx: "sfx/click.wav",
        clickVolume: 0.6,
        sourceAudio: false,
        voice: null,
        captions: [],
        showSafeZones: false,
      }}
    />
    <Composition
      id="TelegramOrder"
      component={TelegramOrder}
      calculateMetadata={async () => {
        await waitForFonts()
        return {}
      }}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      durationInFrames={TELEGRAM_ORDER_FRAMES}
      defaultProps={{ showSafeZones: false }}
    />
    <Folder name="Tools">
      <Composition
        id="PlaceholderRecording"
        component={PlaceholderRecording}
        width={PLACEHOLDER.width}
        height={PLACEHOLDER.height}
        fps={FPS}
        durationInFrames={PLACEHOLDER.frames}
      />
      <Still
        id="ContactSheet"
        component={ContactSheet}
        schema={contactSheetSchema}
        calculateMetadata={({ props }) => sheetSize(props)}
        width={1080}
        height={1080}
        defaultProps={{
          title: "Contact sheet",
          columns: 3,
          cellWidth: 360,
          aspect: 9 / 16,
          cells: [],
        }}
      />
    </Folder>
  </>
)
