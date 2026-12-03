import type { Metadata } from "next"

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form"
import { readResetPasswordOtpCookie } from "@/lib/auth/dal"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
  title: "Forgot password",
  description: "Request a password reset code for your HangBong workspace.",
}

export default async function ForgotPasswordPage() {
  const pending = await readResetPasswordOtpCookie()

  return (
    <ForgotPasswordForm
      initialStep={pending?.stage ?? "request"}
      initialPendingEmail={pending?.email ?? null}
    />
  )
}
