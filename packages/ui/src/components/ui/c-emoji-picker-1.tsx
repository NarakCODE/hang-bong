"use client"

import { useState } from "react"

import { Card } from "@workspace/ui/components/ui/card"
import {
  EmojiPicker,
  EmojiPickerPanel,
} from "@workspace/ui/components/ui/emoji-picker"

/**
 * ReUI `c-emoji-picker-1`: a controlled inline picker.
 * The footer preview falls back to the value, and the panel announces each pick.
 */
export function Pattern() {
  const [value, setValue] = useState<string | null>(null)

  return (
    <Card className="w-fit border border-border-gray py-0 shadow-none">
      <EmojiPicker value={value} onValueChange={setValue}>
        <EmojiPickerPanel />
      </EmojiPicker>
    </Card>
  )
}
