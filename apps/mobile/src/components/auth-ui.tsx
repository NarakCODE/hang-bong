import { useMutation, useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import * as Linking from 'expo-linking'
import { type SFSymbol } from 'expo-symbols'
import * as WebBrowser from 'expo-web-browser'
import { useEffect, useState, type ComponentRef, type ReactNode, type RefObject } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ColorValue,
  type TextInputProps,
} from 'react-native'

import { authApi } from '@/lib/auth-api'
import { AppRemixIcon } from '@/lib/icons'
import { useTheme } from '@/lib/theme'
import type { AuthProviderName, LoginResult } from '@/lib/types'

WebBrowser.maybeCompleteAuthSession()

export function triggerHaptic(kind: 'light' | 'success' | 'error' = 'light') {
  if (process.env.EXPO_OS !== 'ios') return
  if (kind === 'success') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
  } else if (kind === 'error') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
  } else {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  }
}

export function AppIcon({
  name,
  fallbackText,
  color,
  size = 18,
}: {
  name: SFSymbol
  fallbackText: string
  color: ColorValue
  size?: number
}) {
  return (
    <AppRemixIcon
      name={name}
      color={color}
      size={size}
      fallback={
        <Text style={{ color, fontSize: Math.max(12, size - 2), fontWeight: '600' }}>
          {fallbackText}
        </Text>
      }
    />
  )
}

/** Apple HIG inset-grouped section: uppercase header, elevated white/dark cell group, native footnote footer. */
export function GroupedSection({
  header,
  footer,
  footerTone = 'muted',
  children,
}: {
  header?: string
  footer?: string | null
  footerTone?: 'muted' | 'error' | 'success'
  children: ReactNode
}) {
  const theme = useTheme()
  const footerColor =
    footerTone === 'error'
      ? theme.systemRed
      : footerTone === 'success'
        ? theme.systemGreen
        : theme.muted

  return (
    <View style={{ gap: 6 }}>
      {header ? (
        <Text
          style={{
            color: theme.muted,
            fontSize: 13,
            fontWeight: '400',
            textTransform: 'uppercase',
            letterSpacing: 0.2,
            paddingHorizontal: 16,
          }}>
          {header}
        </Text>
      ) : null}

      <View
        style={{
          backgroundColor: theme.card,
          borderRadius: 12,
          borderCurve: 'continuous',
          overflow: 'hidden',
        }}>
        {children}
      </View>

      {footer ? (
        <Text
          selectable={footerTone === 'error'}
          accessibilityLiveRegion={footerTone === 'error' ? 'polite' : 'none'}
          style={{
            color: footerColor,
            fontSize: 13,
            lineHeight: 18,
            paddingHorizontal: 16,
          }}>
          {footer}
        </Text>
      ) : null}
    </View>
  )
}

export function GroupedDivider({ inset = 16 }: { inset?: number }) {
  const theme = useTheme()
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: theme.border,
        marginLeft: inset,
      }}
    />
  )
}

/** Native iOS inset-grouped text input row (no per-field box borders, hairline separated). */
export function GroupedInputRow({
  label,
  passwordToggle,
  secureTextEntry,
  inputRef,
  ...props
}: TextInputProps & {
  label?: string
  passwordToggle?: boolean
  inputRef?: RefObject<ComponentRef<typeof TextInput> | null>
}) {
  const theme = useTheme()
  const [hidden, setHidden] = useState(Boolean(secureTextEntry))

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 46,
        paddingHorizontal: 16,
        gap: 12,
      }}>
      {label ? (
        <Text style={{ color: theme.text, fontSize: 17, width: 92 }} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
      <TextInput
        ref={inputRef}
        accessibilityLabel={label ?? props.placeholder}
        placeholderTextColor={theme.muted as string}
        secureTextEntry={passwordToggle ? hidden : secureTextEntry}
        clearButtonMode={passwordToggle || props.editable === false ? 'never' : 'while-editing'}
        style={{
          flex: 1,
          minHeight: 44,
          fontSize: 17,
          color: props.editable === false ? theme.muted : theme.text,
        }}
        {...props}
      />
      {passwordToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
          hitSlop={10}
          onPress={() => {
            triggerHaptic('light')
            setHidden((prev) => !prev)
          }}
          style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
          <AppIcon
            name={hidden ? 'eye' : 'eye.slash'}
            fallbackText={hidden ? 'Show' : 'Hide'}
            color={theme.muted}
            size={18}
          />
        </Pressable>
      ) : null}
    </View>
  )
}

/** Native iOS grouped 6-digit OTP row with native oneTimeCode autofill and tabular tracking. */
export function GroupedOtpRow({
  value,
  onChange,
  onComplete,
  autoFocus = true,
  testID = 'otp-input',
}: {
  value: string
  onChange: (code: string) => void
  onComplete?: (code: string) => void
  autoFocus?: boolean
  testID?: string
}) {
  const theme = useTheme()

  const handleChange = (raw: string) => {
    const cleaned = raw.replace(/\D/g, '').slice(0, 6)
    onChange(cleaned)
    if (cleaned.length === 6 && cleaned !== value) {
      triggerHaptic('light')
      onComplete?.(cleaned)
    }
  }

  return (
    <View style={{ minHeight: 54, justifyContent: 'center', paddingHorizontal: 16 }}>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={handleChange}
        placeholder="000000"
        placeholderTextColor={theme.muted as string}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus={autoFocus}
        accessibilityLabel="6-digit verification code"
        style={{
          fontSize: 28,
          fontWeight: '600',
          letterSpacing: 10,
          textAlign: 'center',
          color: theme.text,
          fontVariant: ['tabular-nums'],
          paddingVertical: 10,
        }}
      />
    </View>
  )
}

export function ResendCodeRow({
  cooldownUntil,
  onResend,
  pending,
}: {
  cooldownUntil: number
  onResend: () => void
  pending?: boolean
}) {
  const theme = useTheme()
  const [now, setNow] = useState(() => Date.now())
  const remaining = Math.max(0, Math.ceil((cooldownUntil - now) / 1000))

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return
    const timer = setInterval(() => {
      const tick = Date.now()
      setNow(tick)
      if (tick >= cooldownUntil) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [cooldownUntil])

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
      <Text style={{ color: theme.muted, fontSize: 15 }}>Didn&apos;t receive a code?</Text>
      {remaining > 0 ? (
        <Text
          style={{
            color: theme.muted,
            fontSize: 15,
            fontVariant: ['tabular-nums'],
          }}>
          Resend in {remaining}s
        </Text>
      ) : (
        <Pressable
          testID="resend-otp"
          accessibilityRole="button"
          disabled={pending}
          onPress={() => {
            triggerHaptic('light')
            onResend()
          }}
          hitSlop={8}
          style={({ pressed }) => ({ opacity: pending ? 0.5 : pressed ? 0.5 : 1 })}>
          <Text style={{ color: theme.accent, fontSize: 15 }}>
            {pending ? 'Sending...' : 'Resend Code'}
          </Text>
        </Pressable>
      )}
    </View>
  )
}

export function passwordHintText(password: string, confirmPassword?: string): {
  text: string
  tone: 'muted' | 'error' | 'success'
} {
  if (confirmPassword && confirmPassword.length > 0 && password !== confirmPassword) {
    return { text: 'Passwords do not match.', tone: 'error' }
  }
  if (password.length === 0) {
    return { text: 'Use at least 10 characters with mixed case and a number or symbol.', tone: 'muted' }
  }
  if (password.length < 10) {
    return { text: `${10 - password.length} more characters required.`, tone: 'muted' }
  }
  const strong =
    password.length >= 12 && /[a-z]/.test(password) && /[A-Z]/.test(password) && /[\d\W_]/.test(password)
  return strong
    ? { text: 'Strong password.', tone: 'success' }
    : { text: 'Meets minimum length. Add uppercase, numbers, or symbols for a stronger password.', tone: 'muted' }
}

const PROVIDER_META: Record<AuthProviderName, { label: string; icon: SFSymbol; fallback: string }> =
  {
    google: { label: 'Continue with Google', icon: 'globe', fallback: 'G' },
    telegram: { label: 'Continue with Telegram', icon: 'paperplane.fill', fallback: 'T' },
    facebook: { label: 'Continue with Facebook', icon: 'person.2.fill', fallback: 'F' },
  }

export function SocialAuthSection({
  onResult,
  onError,
}: {
  onResult: (result: LoginResult) => Promise<void> | void
  onError: (message: string) => void
}) {
  const theme = useTheme()
  const providersQuery = useQuery({
    queryKey: ['auth', 'providers'],
    queryFn: authApi.getProviders,
    staleTime: 5 * 60_000,
    retry: false,
  })

  const oauthMutation = useMutation({
    mutationFn: async (provider: AuthProviderName) => {
      const redirectUri = Linking.createURL('auth-callback')
      const { authUrl } = await authApi.startOAuth(provider, redirectUri)
      const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri)
      if (result.type !== 'success' || !result.url) return null
      const parsed = Linking.parse(result.url)
      const code = typeof parsed.queryParams?.code === 'string' ? parsed.queryParams.code : ''
      const state = typeof parsed.queryParams?.state === 'string' ? parsed.queryParams.state : ''
      if (!code || !state) throw new Error('Sign-in did not return an authorization code.')
      return authApi.completeOAuth(provider, { code, state, redirectUri })
    },
    onSuccess: async (data) => {
      if (!data) return
      triggerHaptic('success')
      await onResult(data)
    },
    onError: (error) => {
      triggerHaptic('error')
      onError(error instanceof Error ? error.message : 'Could not complete social sign-in.')
    },
  })

  const enabled = (['google', 'telegram', 'facebook'] as AuthProviderName[]).filter(
    (provider) => providersQuery.data?.[provider]
  )

  if (enabled.length === 0) return null

  return (
    <GroupedSection header="Or sign in with">
      {enabled.map((provider, index) => {
        const meta = PROVIDER_META[provider]
        const isBusy = oauthMutation.isPending && oauthMutation.variables === provider
        return (
          <View key={provider}>
            {index > 0 ? <GroupedDivider inset={46} /> : null}
            <Pressable
              testID={`oauth-${provider}`}
              accessibilityRole="button"
              disabled={oauthMutation.isPending}
              onPress={() => oauthMutation.mutate(provider)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 46,
                paddingHorizontal: 16,
                gap: 12,
                opacity: oauthMutation.isPending ? 0.5 : pressed ? 0.6 : 1,
              })}>
              {isBusy ? (
                <ActivityIndicator size="small" color={theme.accent as string} />
              ) : (
                <AppIcon
                  name={meta.icon}
                  fallbackText={meta.fallback}
                  color={theme.accent}
                  size={18}
                />
              )}
              <Text style={{ flex: 1, color: theme.text, fontSize: 17 }}>{meta.label}</Text>
              <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
            </Pressable>
          </View>
        )
      })}
    </GroupedSection>
  )
}
