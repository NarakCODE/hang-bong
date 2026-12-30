import { useQuery, useQueryClient } from '@tanstack/react-query'
import * as SecureStore from 'expo-secure-store'
import { createContext, use, useCallback, useEffect, useState, type ReactNode } from 'react'

import { api, ApiError } from './api'
import { authApi } from './auth-api'
import type { SessionUser, Store } from './types'

const TOKEN_KEY = 'hangbong.token'
const STORE_KEY = 'hangbong.store'

type Session = {
  /** False until the saved sign-in has been read from the device. */
  ready: boolean
  token: string | null
  user: SessionUser | undefined
  userError: Error | null
  reloadUser: () => void
  stores: Store[] | undefined
  storesError: Error | null
  reloadStores: () => void
  store: Store | undefined
  selectStore: (id: string) => void
  signIn: (token: string) => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function useSession(): Session {
  const session = use(SessionContext)
  if (!session) throw new Error('useSession must be used inside SessionProvider')
  return session
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [ready, setReady] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [storeId, setStoreId] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([SecureStore.getItemAsync(TOKEN_KEY), SecureStore.getItemAsync(STORE_KEY)])
      .then(([savedToken, savedStore]) => {
        setToken(savedToken)
        setStoreId(savedStore)
      })
      .finally(() => setReady(true))
  }, [])

  const signIn = useCallback(
    async (next: string) => {
      await SecureStore.setItemAsync(TOKEN_KEY, next)
      setToken(next)
      await queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    },
    [queryClient]
  )

  const signOut = useCallback(async () => {
    const previous = token
    await SecureStore.deleteItemAsync(TOKEN_KEY)
    setToken(null)
    queryClient.clear()
    if (previous) void authApi.logout(previous)
  }, [queryClient, token])

  const selectStore = useCallback((id: string) => {
    setStoreId(id)
    void SecureStore.setItemAsync(STORE_KEY, id)
  }, [])

  const userQuery = useQuery({
    queryKey: ['auth', 'me', token],
    enabled: Boolean(token),
    queryFn: () => authApi.getMe(token!),
  })

  const storesApproved = userQuery.data?.approvalStatus === 'approved'

  const storesQuery = useQuery({
    queryKey: ['stores'],
    enabled: Boolean(token) && (storesApproved || Boolean(userQuery.error)),
    queryFn: async () => (await api<{ data: Store[] }>('/api/v1/stores', { token })).data,
  })

  // An expired or revoked token sends the user back to sign-in, whichever request found it.
  useEffect(() => {
    return queryClient.getQueryCache().subscribe((event) => {
      const error = event.query.state.error
      if (error instanceof ApiError && error.status === 401) void signOut()
    })
  }, [queryClient, signOut])

  const stores = storesQuery.data
  const store = stores?.find((item) => item.id === storeId) ?? stores?.[0]

  return (
    <SessionContext
      value={{
        ready,
        token,
        user: userQuery.data,
        userError: userQuery.error,
        reloadUser: () => void userQuery.refetch(),
        stores,
        storesError: storesQuery.error,
        reloadStores: () => void storesQuery.refetch(),
        store,
        selectStore,
        signIn,
        signOut,
      }}>
      {children}
    </SessionContext>
  )
}
