import { useMutation } from '@tanstack/react-query'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, ScrollView, View } from 'react-native'

import {
  GroupedDivider,
  GroupedInputRow,
  GroupedOtpRow,
  GroupedSection,
  passwordHintText,
  ResendCodeRow,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { authApi } from '@/lib/auth-api'
import { useTheme } from '@/lib/theme'

type Step = 'email' | 'otp' | 'password'

export default function ForgotPasswordScreen() {
  const theme = useTheme()
  const params = useLocalSearchParams<{ email?: string }>()

  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '')
  const [verificationToken, setVerificationToken] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const requestMutation = useMutation({
    mutationFn: () => authApi.requestPasswordReset(email),
    onSuccess: (data) => {
      triggerHaptic('success')
      setVerificationToken(data.verificationToken)
      setEmail(data.email)
      setCooldownUntil(Date.now() + data.resendCooldownSeconds * 1000)
      setCode('')
      setNotice(
        data.message ?? 'If an account with that email exists, we sent a 6-digit verification code.'
      )
      setStep('otp')
    },
    onError: () => triggerHaptic('error'),
  })

  const resendMutation = useMutation({
    mutationFn: () => authApi.resendPasswordResetOtp(verificationToken),
    onSuccess: (data) => {
      triggerHaptic('success')
      setCooldownUntil(Date.now() + data.resendCooldownSeconds * 1000)
      setNotice('A new 6-digit verification code has been requested.')
    },
    onError: () => triggerHaptic('error'),
  })

  const verifyMutation = useMutation({
    mutationFn: (otp: string) => authApi.verifyPasswordResetOtp(verificationToken, otp),
    onSuccess: (data) => {
      triggerHaptic('success')
      setResetToken(data.resetToken)
      setNotice(null)
      setStep('password')
    },
    onError: () => triggerHaptic('error'),
  })

  const resetMutation = useMutation({
    mutationFn: () => authApi.resetPassword(resetToken, password),
    onSuccess: () => {
      triggerHaptic('success')
      router.replace({ pathname: '/sign-in', params: { notice: 'password_reset' } })
    },
    onError: () => triggerHaptic('error'),
  })

  const canReset = password.length >= 10 && password === confirmPassword

  const activeError =
    (step === 'email'
      ? requestMutation.error?.message
      : step === 'otp'
        ? (verifyMutation.error?.message ?? resendMutation.error?.message)
        : resetMutation.error?.message) ?? null

  if (step === 'otp') {
    return (
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Verify Code' }} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, gap: 20 }}>
          <GroupedSection
            header="Reset code · Step 2 of 3"
            footer={activeError ?? notice}
            footerTone={activeError ? 'error' : 'muted'}>
            <GroupedOtpRow
              testID="reset-otp"
              value={code}
              onChange={setCode}
              onComplete={(completed) => {
                if (!verifyMutation.isPending) verifyMutation.mutate(completed)
              }}
            />
          </GroupedSection>

          <View style={{ gap: 12 }}>
            <NativeButton
              label="Verify Code"
              testID="reset-verify"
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

  if (step === 'password') {
    const hint = passwordHintText(password, confirmPassword)
    return (
      <KeyboardAvoidingView
        behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'New Password' }} />
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
          <GroupedSection
            header="New password · Step 3 of 3"
            footer={activeError ?? hint.text}
            footerTone={activeError ? 'error' : hint.tone}>
            <GroupedInputRow
              label="Password"
              testID="reset-password"
              value={password}
              onChangeText={setPassword}
              placeholder="10+ characters"
              secureTextEntry
              passwordToggle
              textContentType="newPassword"
              autoComplete="new-password"
              autoFocus
            />
            <GroupedDivider />
            <GroupedInputRow
              label="Confirm"
              testID="reset-confirm-password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter password"
              secureTextEntry
              passwordToggle
              textContentType="newPassword"
              returnKeyType="go"
              onSubmitEditing={() => {
                if (canReset && !resetMutation.isPending) resetMutation.mutate()
              }}
            />
          </GroupedSection>

          <NativeButton
            label="Update Password"
            testID="reset-submit"
            onPress={() => resetMutation.mutate()}
            pending={resetMutation.isPending}
            disabled={!canReset}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    )
  }

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Reset Password' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, gap: 20 }}>
        <GroupedSection
          header="Account email · Step 1 of 3"
          footer={
            activeError ??
            "Enter the email linked to your account and we'll send a 6-digit verification code."
          }
          footerTone={activeError ? 'error' : 'muted'}>
          <GroupedInputRow
            label="Email"
            testID="forgot-email"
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
              if (email.trim().includes('@') && !requestMutation.isPending) requestMutation.mutate()
            }}
          />
        </GroupedSection>

        <NativeButton
          label="Send Verification Code"
          testID="forgot-submit"
          onPress={() => requestMutation.mutate()}
          pending={requestMutation.isPending}
          disabled={!email.trim().includes('@')}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  )
}
