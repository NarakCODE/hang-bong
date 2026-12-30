import { api } from './api'
import type {
  AuthProviderName,
  AuthProviders,
  ForgotPasswordVerifyResult,
  LoginResult,
  MfaSetupResult,
  OtpResendResult,
  OtpStartResult,
  RegisterVerifyResult,
  SessionUser,
} from './types'

export const authApi = {
  getProviders: () =>
    api<{ data: AuthProviders }>('/api/v1/auth/providers').then((r) => r.data),

  login: (email: string, password: string) =>
    api<{ data: LoginResult }>('/api/v1/auth/login', {
      method: 'POST',
      body: { email: email.trim().toLowerCase(), password },
    }).then((r) => r.data),

  verifyMfa: (challengeToken: string, code: string) =>
    api<{ data: { accessToken: string } }>('/api/v1/auth/mfa/verify', {
      method: 'POST',
      body: { challengeToken, code },
    }).then((r) => r.data),

  startRegister: (email: string) =>
    api<{ data: OtpStartResult }>('/api/v1/auth/register/start', {
      method: 'POST',
      body: { email: email.trim().toLowerCase() },
    }).then((r) => r.data),

  resendRegisterOtp: (verificationToken: string) =>
    api<{ data: OtpResendResult }>('/api/v1/auth/register/resend', {
      method: 'POST',
      body: { verificationToken },
    }).then((r) => r.data),

  verifyRegisterOtp: (verificationToken: string, code: string) =>
    api<{ data: RegisterVerifyResult }>('/api/v1/auth/register/verify', {
      method: 'POST',
      body: { verificationToken, code },
    }).then((r) => r.data),

  completeRegister: (completionToken: string, displayName: string, password: string) =>
    api<{ data: { accessToken: string } }>('/api/v1/auth/register/complete', {
      method: 'POST',
      body: { completionToken, displayName: displayName.trim(), password },
    }).then((r) => r.data),

  requestPasswordReset: (email: string) =>
    api<{ data: OtpStartResult }>('/api/v1/auth/forgot-password', {
      method: 'POST',
      body: { email: email.trim().toLowerCase() },
    }).then((r) => r.data),

  resendPasswordResetOtp: (verificationToken: string) =>
    api<{ data: OtpResendResult }>('/api/v1/auth/forgot-password/resend', {
      method: 'POST',
      body: { verificationToken },
    }).then((r) => r.data),

  verifyPasswordResetOtp: (verificationToken: string, code: string) =>
    api<{ data: ForgotPasswordVerifyResult }>('/api/v1/auth/forgot-password/verify', {
      method: 'POST',
      body: { verificationToken, code },
    }).then((r) => r.data),

  resetPassword: (token: string, password: string) =>
    api<{ data: { ok: boolean } }>('/api/v1/auth/reset-password', {
      method: 'POST',
      body: { token, password },
    }).then((r) => r.data),

  startOAuth: (provider: AuthProviderName, redirectUri: string) =>
    api<{ data: { authUrl: string; state: string } }>(`/api/v1/auth/${provider}/start`, {
      method: 'POST',
      body: { redirectUri },
    }).then((r) => r.data),

  completeOAuth: (
    provider: AuthProviderName,
    input: { code: string; state: string; redirectUri: string }
  ) =>
    api<{ data: LoginResult }>(`/api/v1/auth/${provider}/callback`, {
      method: 'POST',
      body: input,
    }).then((r) => r.data),

  getMe: (token: string) =>
    api<{ data: SessionUser }>('/api/v1/auth/me', { token }).then((r) => r.data),

  updateProfile: (token: string, displayName: string) =>
    api<{ data: SessionUser }>('/api/v1/auth/me', {
      method: 'PATCH',
      token,
      body: { displayName: displayName.trim() },
    }).then((r) => r.data),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    api<{ data: { accessToken: string } }>('/api/v1/auth/password/change', {
      method: 'POST',
      token,
      body: { currentPassword, newPassword },
    }).then((r) => r.data),

  setupPassword: (token: string, password: string) =>
    api<{ data: { accessToken: string } }>('/api/v1/auth/password/setup', {
      method: 'POST',
      token,
      body: { password },
    }).then((r) => r.data),

  beginMfaSetup: (token: string, password?: string) =>
    api<{ data: MfaSetupResult }>('/api/v1/auth/mfa/setup', {
      method: 'POST',
      token,
      body: password ? { password } : {},
    }).then((r) => r.data),

  confirmMfa: (token: string, code: string) =>
    api<{ data: { accessToken: string } }>('/api/v1/auth/mfa/confirm', {
      method: 'POST',
      token,
      body: { code },
    }).then((r) => r.data),

  startBindEmail: (token: string, email: string) =>
    api<{ data: OtpStartResult }>('/api/v1/auth/email/bind/start', {
      method: 'POST',
      token,
      body: { email: email.trim().toLowerCase() },
    }).then((r) => r.data),

  resendBindEmailOtp: (token: string, verificationToken: string) =>
    api<{ data: OtpResendResult }>('/api/v1/auth/email/bind/resend', {
      method: 'POST',
      token,
      body: { verificationToken },
    }).then((r) => r.data),

  verifyBindEmailOtp: (token: string, verificationToken: string, code: string) =>
    api<{ data: { accessToken: string } }>('/api/v1/auth/email/bind/verify', {
      method: 'POST',
      token,
      body: { verificationToken, code },
    }).then((r) => r.data),

  requestApprovalReview: (token: string) =>
    api<{ data: { sent?: boolean; message?: string } }>('/api/v1/auth/me/email-super-admin', {
      method: 'POST',
      token,
    }).then((r) => r.data),

  logout: (token: string | null) =>
    api<{ data: { ok: boolean } }>('/api/v1/auth/logout', {
      method: 'POST',
      token,
    }).catch(() => undefined),
}
