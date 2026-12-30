import { useMutation } from '@tanstack/react-query'
import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { KeyboardAvoidingView, ScrollView, Text, View } from 'react-native'

import {
  AppIcon,
  GroupedDivider,
  GroupedInputRow,
  GroupedOtpRow,
  GroupedSection,
  passwordHintText,
  ResendCodeRow,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { NativeSegmented } from '@/components/native-segmented'
import { authApi } from '@/lib/auth-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'
import type { MfaSetupResult } from '@/lib/types'

type Section = 'profile' | 'password' | 'mfa' | 'email'

export default function SecurityScreen() {
  const theme = useTheme()
  const params = useLocalSearchParams<{ section?: string }>()
  const { user } = useSession()

  const initial: Section =
    params.section === 'password' || params.section === 'mfa' || params.section === 'email'
      ? params.section
      : 'profile'
  const [section, setSection] = useState<Section>(initial)

  const options: { value: Section; label: string }[] = [
    { value: 'profile', label: 'Profile' },
    { value: 'password', label: 'Password' },
    { value: 'mfa', label: '2FA' },
    ...(user && !user.email ? [{ value: 'email' as const, label: 'Email' }] : []),
  ]

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <Stack.Screen options={{ title: 'Account & Security' }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <NativeSegmented options={options} value={section} onChange={setSection} />

        {section === 'profile' ? <ProfileSection /> : null}
        {section === 'password' ? <PasswordSection /> : null}
        {section === 'mfa' ? <MfaSection /> : null}
        {section === 'email' ? <BindEmailSection /> : null}
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

function ProfileSection() {
  const { token, user, reloadUser } = useSession()
  const [displayName, setDisplayName] = useState(user?.displayName ?? '')
  const [saved, setSaved] = useState(false)

  const mutation = useMutation({
    mutationFn: () => authApi.updateProfile(token!, displayName),
    onSuccess: () => {
      triggerHaptic('success')
      setSaved(true)
      reloadUser()
    },
    onError: () => triggerHaptic('error'),
  })

  const dirty = displayName.trim().length > 0 && displayName.trim() !== (user?.displayName ?? '')

  const footer =
    mutation.error?.message ??
    (saved
      ? 'Your display name has been updated.'
      : 'Your verified sign-in email cannot be edited here.')
  const footerTone = mutation.error ? 'error' : saved ? 'success' : 'muted'

  return (
    <View style={{ gap: 20 }}>
      <GroupedSection header="Identity" footer={footer} footerTone={footerTone}>
        <GroupedInputRow
          label="Name"
          testID="profile-name"
          value={displayName}
          onChangeText={(value) => {
            setDisplayName(value)
            if (saved) setSaved(false)
          }}
          placeholder="Your name"
          textContentType="name"
          autoCapitalize="words"
        />
        {user?.email ? (
          <>
            <GroupedDivider />
            <GroupedInputRow label="Email" value={user.email} editable={false} />
          </>
        ) : null}
      </GroupedSection>

      <NativeButton
        label="Save Changes"
        testID="profile-save"
        onPress={() => mutation.mutate()}
        pending={mutation.isPending}
        disabled={!dirty}
      />
    </View>
  )
}

function PasswordSection() {
  const { token, user, signIn, reloadUser } = useSession()
  const hasPassword = Boolean(user?.hasPassword)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saved, setSaved] = useState(false)

  const mutation = useMutation({
    mutationFn: () =>
      hasPassword
        ? authApi.changePassword(token!, currentPassword, newPassword)
        : authApi.setupPassword(token!, newPassword),
    onSuccess: async (data) => {
      triggerHaptic('success')
      await signIn(data.accessToken)
      reloadUser()
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setSaved(true)
    },
    onError: () => triggerHaptic('error'),
  })

  const canSave =
    newPassword.length >= 10 &&
    newPassword === confirmPassword &&
    (!hasPassword || currentPassword.length > 0)

  const hint = passwordHintText(newPassword, confirmPassword)
  const footer =
    mutation.error?.message ??
    (saved ? 'Password updated. Other active sessions were signed out.' : hint.text)
  const footerTone = mutation.error ? 'error' : saved ? 'success' : hint.tone

  return (
    <View style={{ gap: 20 }}>
      {hasPassword ? (
        <GroupedSection header="Current Password">
          <GroupedInputRow
            label="Current"
            testID="current-password"
            value={currentPassword}
            onChangeText={(value) => {
              setCurrentPassword(value)
              if (saved) setSaved(false)
            }}
            placeholder="Required"
            secureTextEntry
            passwordToggle
            textContentType="password"
          />
        </GroupedSection>
      ) : null}

      <GroupedSection
        header={hasPassword ? 'New Password' : 'Create Password'}
        footer={footer}
        footerTone={footerTone}>
        <GroupedInputRow
          label="New"
          testID="new-password"
          value={newPassword}
          onChangeText={(value) => {
            setNewPassword(value)
            if (saved) setSaved(false)
          }}
          placeholder="10+ characters"
          secureTextEntry
          passwordToggle
          textContentType="newPassword"
        />
        <GroupedDivider />
        <GroupedInputRow
          label="Confirm"
          testID="confirm-new-password"
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          placeholder="Re-enter password"
          secureTextEntry
          passwordToggle
          textContentType="newPassword"
        />
      </GroupedSection>

      <NativeButton
        label={hasPassword ? 'Update Password' : 'Save Password'}
        testID="password-save"
        onPress={() => mutation.mutate()}
        pending={mutation.isPending}
        disabled={!canSave}
      />
    </View>
  )
}

function MfaSection() {
  const theme = useTheme()
  const { token, user, signIn, reloadUser } = useSession()
  const [password, setPassword] = useState('')
  const [setupData, setSetupData] = useState<MfaSetupResult | null>(null)
  const [code, setCode] = useState('')
  const [enabledNow, setEnabledNow] = useState(false)

  const beginMutation = useMutation({
    mutationFn: () => authApi.beginMfaSetup(token!, user?.hasPassword ? password : undefined),
    onSuccess: (data) => {
      triggerHaptic('success')
      setSetupData(data)
      setCode('')
    },
    onError: () => triggerHaptic('error'),
  })

  const confirmMutation = useMutation({
    mutationFn: (otp: string) => authApi.confirmMfa(token!, otp),
    onSuccess: async (data) => {
      triggerHaptic('success')
      await signIn(data.accessToken)
      reloadUser()
      setSetupData(null)
      setPassword('')
      setCode('')
      setEnabledNow(true)
    },
    onError: () => triggerHaptic('error'),
  })

  if (user?.mfaEnabled || enabledNow) {
    return (
      <GroupedSection
        header="Status"
        footer="Your account requires a 6-digit authenticator code when signing in.">
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 16,
          }}>
          <AppIcon
            name="checkmark.shield.fill"
            fallbackText="2FA"
            color={theme.systemGreen}
            size={24}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>
              Authenticator App Active
            </Text>
            <Text style={{ color: theme.muted, fontSize: 14 }}>Protected with TOTP</Text>
          </View>
        </View>
      </GroupedSection>
    )
  }

  if (setupData) {
    return (
      <View style={{ gap: 20 }}>
        <GroupedSection
          header="Setup Key"
          footer="Touch and hold the key to copy it into Apple Passwords, Google Authenticator, or 1Password.">
          <View style={{ padding: 16 }}>
            <Text
              selectable
              style={{
                color: theme.text,
                fontSize: 17,
                fontWeight: '600',
                letterSpacing: 1.5,
                fontVariant: ['tabular-nums'],
              }}>
              {setupData.secret}
            </Text>
          </View>
        </GroupedSection>

        <GroupedSection
          header="Verification Code"
          footer={
            confirmMutation.error?.message ?? 'Enter the 6-digit code from your authenticator app.'
          }
          footerTone={confirmMutation.error ? 'error' : 'muted'}>
          <GroupedOtpRow
            testID="mfa-setup-otp"
            value={code}
            onChange={setCode}
            onComplete={(completed) => {
              if (!confirmMutation.isPending) confirmMutation.mutate(completed)
            }}
          />
        </GroupedSection>

        <View style={{ gap: 8 }}>
          <NativeButton
            label="Confirm & Enable 2FA"
            testID="mfa-confirm"
            onPress={() => confirmMutation.mutate(code)}
            pending={confirmMutation.isPending}
            disabled={code.length !== 6}
          />
          <NativeButton
            label="Cancel"
            variant="ghost"
            onPress={() => {
              setSetupData(null)
              setCode('')
              confirmMutation.reset()
            }}
          />
        </View>
      </View>
    )
  }

  return (
    <View style={{ gap: 20 }}>
      <GroupedSection
        header="Authenticator Setup"
        footer={
          beginMutation.error?.message ??
          'Require a 6-digit authenticator code alongside your password when signing in.'
        }
        footerTone={beginMutation.error ? 'error' : 'muted'}>
        {user?.hasPassword ? (
          <GroupedInputRow
            label="Password"
            testID="mfa-setup-password"
            value={password}
            onChangeText={setPassword}
            placeholder="Confirm password"
            secureTextEntry
            passwordToggle
            textContentType="password"
          />
        ) : (
          <View style={{ padding: 16 }}>
            <Text style={{ color: theme.text, fontSize: 17 }}>Two-Factor Authentication</Text>
          </View>
        )}
      </GroupedSection>

      <NativeButton
        label="Set Up Authenticator"
        testID="mfa-begin"
        onPress={() => beginMutation.mutate()}
        pending={beginMutation.isPending}
        disabled={Boolean(user?.hasPassword && password.length === 0)}
      />
    </View>
  )
}

function BindEmailSection() {
  const { token, signIn, reloadUser } = useSession()
  const [email, setEmail] = useState('')
  const [verificationToken, setVerificationToken] = useState<string | null>(null)
  const [cooldownUntil, setCooldownUntil] = useState(0)
  const [code, setCode] = useState('')
  const [bound, setBound] = useState(false)

  const startMutation = useMutation({
    mutationFn: () => authApi.startBindEmail(token!, email),
    onSuccess: (data) => {
      triggerHaptic('success')
      setVerificationToken(data.verificationToken)
      setEmail(data.email)
      setCooldownUntil(Date.now() + data.resendCooldownSeconds * 1000)
      setCode('')
    },
    onError: () => triggerHaptic('error'),
  })

  const resendMutation = useMutation({
    mutationFn: () => authApi.resendBindEmailOtp(token!, verificationToken!),
    onSuccess: (data) => {
      triggerHaptic('success')
      setCooldownUntil(Date.now() + data.resendCooldownSeconds * 1000)
    },
    onError: () => triggerHaptic('error'),
  })

  const verifyMutation = useMutation({
    mutationFn: (otp: string) => authApi.verifyBindEmailOtp(token!, verificationToken!, otp),
    onSuccess: async (data) => {
      triggerHaptic('success')
      await signIn(data.accessToken)
      reloadUser()
      setVerificationToken(null)
      setBound(true)
    },
    onError: () => triggerHaptic('error'),
  })

  if (bound) {
    return (
      <GroupedSection
        header="Email Linked"
        footer={`${email} is now verified and linked to your account.`}
        footerTone="success">
        <GroupedInputRow label="Email" value={email} editable={false} />
      </GroupedSection>
    )
  }

  if (verificationToken) {
    return (
      <View style={{ gap: 20 }}>
        <GroupedSection
          header="Verification Code"
          footer={verifyMutation.error?.message ?? `Enter the 6-digit code sent to ${email}.`}
          footerTone={verifyMutation.error ? 'error' : 'muted'}>
          <GroupedOtpRow
            testID="bind-email-otp"
            value={code}
            onChange={setCode}
            onComplete={(completed) => {
              if (!verifyMutation.isPending) verifyMutation.mutate(completed)
            }}
          />
        </GroupedSection>

        <NativeButton
          label="Verify Email"
          onPress={() => verifyMutation.mutate(code)}
          pending={verifyMutation.isPending}
          disabled={code.length !== 6}
        />

        <ResendCodeRow
          cooldownUntil={cooldownUntil}
          pending={resendMutation.isPending}
          onResend={() => resendMutation.mutate()}
        />
      </View>
    )
  }

  return (
    <View style={{ gap: 20 }}>
      <GroupedSection
        header="Link Email"
        footer={
          startMutation.error?.message ??
          'Add an email address for password recovery and account alerts.'
        }
        footerTone={startMutation.error ? 'error' : 'muted'}>
        <GroupedInputRow
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="name@company.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </GroupedSection>

      <NativeButton
        label="Send Verification Code"
        onPress={() => startMutation.mutate()}
        pending={startMutation.isPending}
        disabled={!email.trim().includes('@')}
      />
    </View>
  )
}
