import * as React from "react"

/**
 * An editable copy of saved settings. It resets only when these settings change
 * on the server, so saving something else on the page keeps what is being typed.
 */
export function useSyncedDraft<T>(saved: T) {
  const savedKey = JSON.stringify(saved)
  const [syncedKey, setSyncedKey] = React.useState(savedKey)
  const [draft, setDraft] = React.useState(saved)

  if (savedKey !== syncedKey) {
    setSyncedKey(savedKey)
    setDraft(saved)
  }

  return { draft, setDraft, isDirty: JSON.stringify(draft) !== savedKey }
}
