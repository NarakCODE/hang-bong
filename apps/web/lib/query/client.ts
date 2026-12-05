import { isServer, QueryClient } from "@tanstack/react-query"

import { queryRetryDelay, shouldRetryQuery } from "@/lib/query/policies"

export function createAppQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 15 * 60_000,
        retry: shouldRetryQuery,
        retryDelay: queryRetryDelay,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
      },
      mutations: {
        retry: false,
      },
    },
  })
}

export function makeServerQueryClient(): QueryClient {
  return createAppQueryClient()
}

let browserQueryClient: QueryClient | undefined

export function getBrowserQueryClient(): QueryClient {
  if (isServer) {
    return makeServerQueryClient()
  }
  if (!browserQueryClient) {
    browserQueryClient = createAppQueryClient()
  }
  return browserQueryClient
}
