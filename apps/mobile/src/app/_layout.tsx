import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { AppState, useColorScheme } from 'react-native'

import { ApiError } from '@/lib/api'
import { SessionProvider, useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import { useRealtimeSync } from '@/lib/ws'

SplashScreen.preventAutoHideAsync()

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      // Retrying a rejected request (401, 403, 404) only delays the error message.
      retry: (count, error) =>
        count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

export default function RootLayout() {
  const scheme = useColorScheme()
  const theme = useTheme()
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      focusManager.setFocused(state === 'active')
    )
    return () => subscription.remove()
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <SessionProvider>
        <ThemeProvider
          value={{
            ...base,
            colors: {
              ...base.colors,
              primary: theme.nav.primary,
              background: theme.nav.background,
              card: theme.nav.card,
              text: theme.nav.text,
              border: theme.nav.border,
            },
          }}>
          <StatusBar style="auto" />
          <Navigator />
        </ThemeProvider>
      </SessionProvider>
    </QueryClientProvider>
  )
}

function Navigator() {
  const { ready, token } = useSession()
  useRealtimeSync()

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync()
  }, [ready])

  if (!ready) return null

  const authHeaderOptions = {
    headerLargeTitle: true,
    headerTransparent: process.env.EXPO_OS === 'ios',
  }

  return (
    <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
      <Stack.Protected guard={Boolean(token)}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="account" options={{ title: 'Account', presentation: 'modal' }} />
        <Stack.Screen name="security" options={{ title: 'Account & Security' }} />
        <Stack.Screen name="stores/new" options={{ title: 'New Store', presentation: 'modal' }} />
        <Stack.Screen name="orders/[id]" options={{ title: 'Order' }} />
        <Stack.Screen name="inbox/[id]" options={{ title: 'Conversation' }} />
        <Stack.Screen name="products/new" options={{ title: 'New Product', presentation: 'modal' }} />
        <Stack.Screen name="products/[id]" options={{ title: 'Product' }} />
        <Stack.Screen name="categories" options={{ title: 'Categories' }} />
        <Stack.Screen name="customers/index" options={{ title: 'Customers' }} />
        <Stack.Screen name="customers/[id]" options={{ title: 'Customer' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="finance" options={{ title: 'Finance' }} />
        <Stack.Screen name="broadcasts" options={{ title: 'Broadcasts' }} />
        <Stack.Screen name="settings/store" options={{ title: 'Store Settings' }} />
        <Stack.Screen name="settings/payments" options={{ title: 'Payments' }} />
        <Stack.Screen name="settings/delivery" options={{ title: 'Delivery' }} />
        <Stack.Screen name="settings/channels" options={{ title: 'Channels' }} />
        <Stack.Screen name="settings/team" options={{ title: 'Team' }} />
        <Stack.Screen name="settings/billing" options={{ title: 'Plan & Billing' }} />
      </Stack.Protected>
      <Stack.Protected guard={!token}>
        <Stack.Screen name="sign-in" options={{ title: 'Sign In', ...authHeaderOptions }} />
        <Stack.Screen name="sign-up" options={{ title: 'Create Account', ...authHeaderOptions }} />
        <Stack.Screen
          name="forgot-password"
          options={{ title: 'Reset Password', ...authHeaderOptions }}
        />
      </Stack.Protected>
    </Stack>
  )
}
