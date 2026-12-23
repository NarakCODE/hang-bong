"use client"

import * as React from "react"

let activeScopes = 0

/**
 * Turns BoardUI's look on for a migrated route. The wrapper covers the page,
 * and the class on <html> covers modals and menus, which render outside it.
 * Remove this with the `.boardui` class once every page has moved.
 */
export function BoardUIScope({ children }: { children: React.ReactNode }) {
  React.useLayoutEffect(() => {
    activeScopes += 1
    document.documentElement.classList.add("boardui")
    return () => {
      activeScopes -= 1
      if (activeScopes === 0) {
        document.documentElement.classList.remove("boardui")
      }
    }
  }, [])

  return <div className="boardui contents">{children}</div>
}
