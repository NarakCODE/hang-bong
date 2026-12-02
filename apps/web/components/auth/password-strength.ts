export type PasswordStrength = {
  level: "weak" | "fair" | "strong"
  label: string
  scale: number
}

export function getPasswordStrength(password: string): PasswordStrength {
  if (password.length < 10) {
    return {
      level: "weak",
      label: "Too short",
      scale: password.length === 0 ? 0.08 : 0.33,
    }
  }
  const hasMix =
    /[a-zA-Z]/.test(password) &&
    (/[0-9]/.test(password) || /[^a-zA-Z0-9]/.test(password))
  if (password.length >= 12 && hasMix) {
    return { level: "strong", label: "Strong", scale: 1 }
  }
  return { level: "fair", label: "Fair", scale: 0.66 }
}
