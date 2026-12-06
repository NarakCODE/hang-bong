import type { Metadata } from "next"
import { ASCIIShaderDemo } from "@/components/ascii-shader-demo/ascii-shader-demo"

export const metadata: Metadata = {
  title: "ASCII shader background",
  description:
    "Interactive WebGL demonstration of the NarakUI ASCIIShaderBackground hero component.",
}

export default function ASCIIShaderBackgroundDemoPage() {
  return <ASCIIShaderDemo />
}
