"use client"

import * as React from "react"

import { useIsMobile } from "@workspace/ui/hooks/use-mobile"

interface AppFrameValue {
  /** Desktop: the sidebar is folded to its icon rail. */
  collapsed: boolean
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>
  /** Phones: the sidebar is open as a drawer. */
  drawerOpen: boolean
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>
}

const AppFrameContext = React.createContext<AppFrameValue | null>(null)

export function useAppFrame(): AppFrameValue {
  const value = React.useContext(AppFrameContext)
  if (!value) throw new Error("useAppFrame must be used within an AppFrame")
  return value
}

/** Holds the sidebar's state, and toggles it with ⌘B or Ctrl B. */
export function AppFrame({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile()
  const [collapsed, setCollapsed] = React.useState(false)
  const [drawerOpen, setDrawerOpen] = React.useState(false)

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      if (event.key.toLowerCase() !== "b") return
      event.preventDefault()
      const toggle = isMobile ? setDrawerOpen : setCollapsed
      toggle((current) => !current)
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isMobile])

  const value = React.useMemo(
    () => ({
      collapsed,
      setCollapsed,
      drawerOpen: isMobile && drawerOpen,
      setDrawerOpen,
    }),
    [collapsed, drawerOpen, isMobile]
  )

  return (
    <AppFrameContext.Provider value={value}>
      {children}
    </AppFrameContext.Provider>
  )
}
