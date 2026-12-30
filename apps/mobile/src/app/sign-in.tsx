import { useMutation } from '@tanstack/react-query'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useRef, useState, type ComponentRef } from 'react'
import {
  KeyboardAvoidingView,
  ScrollView,
  Text,
  useColorScheme,
  type TextInput,
  View,
} from 'react-native'

import {
  GroupedDivider,
  GroupedInputRow,
  GroupedOtpRow,
  GroupedSection,
  SocialAuthSection,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { IconBadge } from '@/components/ui'
import { authApi } from '@/lib/auth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import type { LoginResult } from '@/lib/types'

export default function SignInScreen() {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const { notice } = useLocalSearchParams<{ notice?: string }>()
  const { signIn } = useSession()
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [challenge, setChallenge] = useState<string | null>(null)
  const [oauthError, setOauthError] = useState<string | null>(null)

  const handleLoginResult = async (result: LoginResult) => {
    if (result.mfaRequired) {
      setChallenge(result.challengeToken)
      setCode('')
      return
    }
    triggerHaptic('success')
    await signIn(result.accessToken)
  }

  const login = useMutation({
    mutationFn: async (overrideCode?: string) => {
      setOauthError(null)
      if (challenge) {
        const data = await authApi.verifyMfa(challenge, overrideCode ?? code)
        triggerHaptic('success')
        await signIn(data.accessToken)
        return
      }
      const result = await authApi.login(email, password)
      await handleLoginResult(result)
    },
    onError: () => triggerHaptic('error'),
  })

  const canSubmit = challenge
    ? code.length === 6
    : email.trim().includes('@') && password.length > 0

  const submit = (overrideCode?: string) => {
    const ready = challenge
      ? (overrideCode ?? code).length === 6
      : email.trim().includes('@') && password.length > 0
    if (ready && !login.isPending) login.mutate(overrideCode)
  }

  const errorMessage = oauthError ?? login.error?.message ?? null

  if (challenge) {
    return (
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Two-Factor Auth' }} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, gap: 24 }}>
          <GroupedSection
            header="Authenticator code"
            footer={errorMessage ?? 'Enter the 6-digit code from your authenticator app.'}
            footerTone={errorMessage ? 'error' : 'muted'}>
            <GroupedOtpRow
              testID="mfa-code"
              value={code}
              onChange={setCode}
              onComplete={(completed) => submit(completed)}
            />
          </GroupedSection>

          <View style={{ gap: 8 }}>
            <NativeButton
              label="Verify & Sign In"
              testID="submit"
              onPress={() => submit()}
              pending={login.isPending}
              disabled={!canSubmit}
            />
            <NativeButton
              label="Use Another Account"
              variant="ghost"
              onPress={() => {
                setChallenge(null)
                setCode('')
                login.reset()
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }

  const formFooter =
    errorMessage ??
    (notice === 'password_reset'
      ? 'Your password was updated. Sign in with your new password.'
      : 'Sign in with your HangBong merchant account.')
  const formFooterTone = errorMessage
    ? 'error'
    : notice === 'password_reset'
      ? 'success'
      : 'muted'

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Sign In' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 4 }}>
          <View
            style={{
              borderRadius: 14,
              borderCurve: 'continuous',
              boxShadow: isDark
                ? '0 8px 24px rgba(10, 132, 255, 0.28)'
                : '0 8px 20px rgba(0, 122, 255, 0.26)',
            }}>
            <IconBadge
              name="bag.fill"
              color={isDark ? '#0A84FF' : '#007AFF'}
              fallback="HB"
              size={52}
              iconSize={26}
            />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '700', lineHeight: 22 }}>
              HangBong Merchant
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.9}
              style={{ color: theme.muted, fontSize: 14, lineHeight: 20 }}>
              Orders, KHQR &amp; chats in one place.
            </Text>
          </View>
        </View>

        <GroupedSection header="HangBong Account" footer={formFooter} footerTone={formFooterTone}>
          <GroupedInputRow
            label="Email"
            testID="email"
            value={email}
            onChangeText={setEmail}
            placeholder="name@company.com"
            keyboardType="email-address"
            textContentType="username"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />
          <GroupedDivider />
          <GroupedInputRow
            inputRef={passwordRef}
            label="Password"
            testID="password"
            value={password}
            onChangeText={setPassword}
            placeholder="Required"
            secureTextEntry
            passwordToggle
            textContentType="password"
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={() => submit()}
          />
        </GroupedSection>

        <View style={{ gap: 8 }}>
          <NativeButton
            label="Sign In"
            testID="submit"
            onPress={() => submit()}
            pending={login.isPending}
            disabled={!canSubmit}
          />
          <NativeButton
            label="Forgot Password?"
            testID="go-forgot-password"
            variant="ghost"
            onPress={() =>
              router.push({
                pathname: '/forgot-password',
                params: email.trim() ? { email: email.trim() } : {},
              })
            }
          />
        </View>

        <SocialAuthSection onResult={handleLoginResult} onError={setOauthError} />

        <NativeButton
          label="Create HangBong Account"
          testID="go-sign-up"
          variant="secondary"
          onPress={() => router.push('/sign-up')}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
