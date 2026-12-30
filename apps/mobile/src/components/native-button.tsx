import { ActivityIndicator, Pressable, Text, type ViewStyle } from 'react-native'

import { useTheme } from '@/lib/theme'

export type NativeButtonProps = {
  label: string
  testID?: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  pending?: boolean
  disabled?: boolean
  style?: ViewStyle
}

export function NativeButton({
  label,
  testID,
  onPress,
  variant = 'primary',
  pending,
  disabled,
  style,
}: NativeButtonProps) {
  const theme = useTheme()
  const colors = {
    primary: { bg: theme.accent, fg: theme.onAccent },
    secondary: { bg: theme.chip, fg: theme.text },
    danger: { bg: theme.tones.red.bg, fg: theme.tones.red.fg },
    ghost: { bg: 'transparent', fg: theme.accent },
  }[variant]
  const inactive = Boolean(disabled || pending)

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: pending }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 48,
          borderRadius: 12,
          borderCurve: 'continuous',
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 16,
          opacity: inactive ? 0.45 : pressed ? 0.78 : 1,
        },
        style,
      ]}>
      {pending ? (
        <ActivityIndicator color={colors.fg as string} />
      ) : (
        <Text style={{ color: colors.fg, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      )}
    </Pressable>
  )
}
