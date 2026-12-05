"use client"

import * as React from "react"
import { QueryClientProvider } from "@tanstack/react-query"

import { getBrowserQueryClient } from "@/lib/query/client"

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const queryClient = getBrowserQueryClient()
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
}
