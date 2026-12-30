import { useMutation } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, ScrollView, View } from 'react-native'

import {
  GroupedDivider,
  GroupedInputRow,
  GroupedOtpRow,
  GroupedSection,
  passwordHintText,
  ResendCodeRow,
  SocialAuthSection,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { authApi } from '@/lib/auth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import type { LoginResult } from '@/lib/types'

type Step = 'email' | 'otp' | 'details'

export default function SignUpScreen() {
  const theme = useTheme()
  const { signIn } = useSession()

  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [verificationToken, setVerificationToken] = useState('')
  const [completionToken, setCompletionToken] = useState('')
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [code, setCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [infoMessage, setInfoMessage] = useState<string | null>(null)
  const [oauthError, setOauthError] = useState<string | null>(null)

  const startMutation = useMutation({
    mutationFn: () => authApi.startRegister(email),
    onSuccess: (data) => {
      triggerHaptic('success')
      setVerificationToken(data.verificationToken)
      setEmail(data.email)
      setCooldownUntil(Date.now() + data.resendCooldownSeconds * 1000)
      setCode('')
      setInfoMessage(`Enter the 6-digit code sent to ${data.email}.`)
      setStep('otp')
    },
    onError: () => triggerHaptic('error'),
  })

  const resendMutation = useMutation({
    mutationFn: () => authApi.resendRegisterOtp(verificationToken),
    onSuccess: (data) => {
      triggerHaptic('success')
      setCooldownUntil(Date.now() + data.resendCooldownSeconds * 1000)
      setInfoMessage(`A new 6-digit code was sent to ${email}.`)
    },
    onError: () => triggerHaptic('error'),
  })

  const verifyMutation = useMutation({
    mutationFn: (otp: string) => authApi.verifyRegisterOtp(verificationToken, otp),
    onSuccess: (data) => {
      triggerHaptic('success')
      setCompletionToken(data.completionToken)
      setInfoMessage(null)
      setStep('details')
    },
    onError: () => triggerHaptic('error'),
  })

  const completeMutation = useMutation({
    mutationFn: () => authApi.completeRegister(completionToken, displayName, password),
    onSuccess: async (data) => {
      triggerHaptic('success')
      await signIn(data.accessToken)
    },
    onError: () => triggerHaptic('error'),
  })

  const handleSocialResult = async (result: LoginResult) => {
    if (result.mfaRequired) {
      router.replace('/sign-in')
      return
    }
    await signIn(result.accessToken)
  }

  const canComplete =
    displayName.trim().length > 0 && password.length >= 10 && password === confirmPassword

  const activeError =
    oauthError ??
    (step === 'email'
      ? startMutation.error?.message
      : step === 'otp'
        ? (verifyMutation.error?.message ?? resendMutation.error?.message)
        : completeMutation.error?.message) ??
    null

  if (step === 'otp') {
    return (
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Verify Email' }} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, gap: 20 }}>
          <GroupedSection
            header="Verification code · Step 2 of 3"
            footer={activeError ?? infoMessage}
            footerTone={activeError ? 'error' : 'muted'}>
            <GroupedOtpRow
              testID="signup-otp"
              value={code}
              onChange={setCode}
              onComplete={(completed) => {
                if (!verifyMutation.isPending) verifyMutation.mutate(completed)
              }}
            />
          </GroupedSection>

          <View style={{ gap: 12 }}>
            <NativeButton
              label="Verify Email"
              testID="signup-verify"
              onPress={() => verifyMutation.mutate(code)}
              pending={verifyMutation.isPending}
              disabled={code.length !== 6}
            />
            <ResendCodeRow
              cooldownUntil={cooldownUntil}
              pending={resendMutation.isPending}
              onResend={() => resendMutation.mutate()}
            />
            <NativeButton
              label="Change Email"
              variant="ghost"
              onPress={() => {
                verifyMutation.reset()
                resendMutation.reset()
                setStep('email')
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }

  if (step === 'details') {
    const hint = passwordHintText(password, confirmPassword)
    return (
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Your Details' }} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
          <GroupedSection
            header="Profile · Step 3 of 3"
            footer={`Verified email: ${email}`}>
            <GroupedInputRow
              label="Name"
              testID="signup-name"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name or business"
              textContentType="name"
              autoComplete="name"
              autoCapitalize="words"
              autoFocus
            />
          </GroupedSection>

          <GroupedSection
            header="Password"
            footer={activeError ?? hint.text}
            footerTone={activeError ? 'error' : hint.tone}>
            <GroupedInputRow
              label="Password"
              testID="signup-password"
              value={password}
              onChangeText={setPassword}
              placeholder="10+ characters"
              secureTextEntry
              passwordToggle
              textContentType="newPassword"
              autoComplete="new-password"
            />
            <GroupedDivider />
            <GroupedInputRow
              label="Confirm"
              testID="signup-confirm-password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter password"
              secureTextEntry
              passwordToggle
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => {
                if (canComplete && !completeMutation.isPending) completeMutation.mutate()
              }}
            />
          </GroupedSection>

          <View style={{ gap: 8 }}>
            <NativeButton
              label="Create Account"
              testID="signup-complete"
              onPress={() => completeMutation.mutate()}
              pending={completeMutation.isPending}
              disabled={!canComplete}
            />
            <NativeButton
              label="Start Over"
              variant="ghost"
              onPress={() => {
                completeMutation.reset()
                setStep('email')
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Create Account' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <GroupedSection
          header="Work email · Step 1 of 3"
          footer={activeError ?? "We'll send a 6-digit verification code to confirm your email."}
          footerTone={activeError ? 'error' : 'muted'}>
          <GroupedInputRow
            label="Email"
            testID="signup-email"
            value={email}
            onChangeText={setEmail}
            placeholder="name@company.com"
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="go"
            onSubmitEditing={() => {
              if (email.trim().includes('@') && !startMutation.isPending) startMutation.mutate()
            }}
          />
        </GroupedSection>

        <NativeButton
          label="Continue"
          testID="signup-start"
          onPress={() => startMutation.mutate()}
          pending={startMutation.isPending}
          disabled={!email.trim().includes('@')}
        />

        <SocialAuthSection onResult={handleSocialResult} onError={setOauthError} />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
