import { type SFSymbol } from 'expo-symbols'
import type { ReactNode } from 'react'
import {
  ActivityIndicator,
  Pressable,
  Text,
  View,
  useColorScheme,
  type ColorValue,
  type ViewStyle,
} from 'react-native'

import { AppRemixIcon } from '@/lib/icons'
import { useTheme, type Tone } from '@/lib/theme'

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme()
  return (
    <View
      style={[
        {
          backgroundColor: theme.card,
          borderRadius: 16,
          borderCurve: 'continuous',
          padding: 16,
          gap: 8,
        },
        style,
      ]}>
      {children}
    </View>
  )
}

export function StatusChip({ label, tone }: { label: string; tone: Tone }) {
  const theme = useTheme()
  const palette = theme.tones[tone]
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: palette.bg,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}>
      <Text
        style={{
          color: palette.fg,
          fontSize: 12,
          fontWeight: '600',
          lineHeight: 16,
          fontVariant: ['tabular-nums'],
        }}>
        {label}
      </Text>
    </View>
  )
}

/** Apple Settings-style solid rounded-square icon badge with white SF Symbol. */
export function IconBadge({
  name,
  color,
  fallback,
  size = 30,
  iconSize,
  style,
}: {
  name: SFSymbol
  color: string
  fallback?: string
  size?: number
  iconSize?: number
  style?: ViewStyle
}) {
  const resolvedIconSize = iconSize ?? Math.round(size * 0.56)
  const radius = Math.round(size * 0.26)
  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderCurve: 'continuous',
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        },
        style,
      ]}>
      <AppRemixIcon
        name={name}
        color="#ffffff"
        size={resolvedIconSize}
        fallback={
          <Text style={{ color: '#ffffff', fontSize: Math.max(11, resolvedIconSize - 2), fontWeight: '700' }}>
            {fallback ?? '•'}
          </Text>
        }
      />
    </View>
  )
}

/** Soft tinted icon badge for KPI cards, quick actions, and guided empty/error states. */
export function SoftIconBadge({
  name,
  color,
  backgroundColor,
  fallback,
  size = 40,
  iconSize,
  shape = 'squircle',
  shadow = false,
  style,
}: {
  name: SFSymbol
  color: ColorValue
  backgroundColor: string
  fallback?: string
  size?: number
  iconSize?: number
  shape?: 'squircle' | 'circle'
  shadow?: boolean
  style?: ViewStyle
}) {
  const isDark = useColorScheme() === 'dark'
  const resolvedIconSize = iconSize ?? Math.round(size * 0.48)
  const radius = shape === 'circle' ? size / 2 : Math.round(size * 0.3)

  return (
    <View
      style={[
        {
          width: size,
          height: size,
          borderRadius: radius,
          borderCurve: 'continuous',
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
          ...(shadow && !isDark
            ? {
                boxShadow: `0 6px 16px ${backgroundColor}`,
              }
            : null),
        },
        style,
      ]}>
      <AppRemixIcon
        name={name}
        color={color}
        size={resolvedIconSize}
        fallback={
          <Text style={{ color, fontSize: Math.max(12, resolvedIconSize - 2), fontWeight: '700' }}>
            {fallback ?? '•'}
          </Text>
        }
      />
    </View>
  )
}

type ButtonProps = {
  label: string
  testID?: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  pending?: boolean
  disabled?: boolean
  style?: ViewStyle
}

export function Button({
  label,
  testID,
  onPress,
  variant = 'primary',
  pending,
  disabled,
  style,
}: ButtonProps) {
  const theme = useTheme()
  const palette = {
    primary: { bg: theme.accent, fg: theme.onAccent },
    secondary: { bg: theme.chip, fg: theme.text },
    danger: { bg: theme.tones.red.bg, fg: theme.systemRed },
    ghost: { bg: 'transparent', fg: theme.accent },
  }[variant]
  const inactive = Boolean(disabled || pending)

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: Boolean(pending) }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 46,
          borderRadius: 12,
          borderCurve: 'continuous',
          backgroundColor: palette.bg,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 16,
          opacity: inactive ? 0.5 : pressed ? 0.76 : 1,
          transform: [{ scale: pressed && !inactive ? 0.985 : 1 }],
        },
        style,
      ]}>
      {pending ? (
        <ActivityIndicator color={palette.fg as string} />
      ) : (
        <Text
          style={{
            color: palette.fg,
            fontSize: 16,
            fontWeight: '600',
            lineHeight: 22,
          }}>
          {label}
        </Text>
      )}
    </Pressable>
  )
}

/** Full-area loading, error and empty states with optional guided icon disc and actions. */
export function StateView({
  title,
  message,
  loading,
  icon,
  iconColor,
  iconBg,
  action,
  secondaryAction,
}: {
  title?: string
  message?: string
  loading?: boolean
  icon?: SFSymbol
  iconColor?: ColorValue
  iconBg?: string
  action?: { label: string; onPress: () => void }
  secondaryAction?: { label: string; onPress: () => void }
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const resolvedIconColor = iconColor ?? theme.accent
  const resolvedIconBg =
    iconBg ?? (isDark ? 'rgba(10, 132, 255, 0.18)' : 'rgba(0, 122, 255, 0.12)')

  return (
    <View
      style={{
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        paddingVertical: 40,
        gap: 12,
      }}>
      {loading ? (
        <ActivityIndicator size="large" color={theme.accent as string} />
      ) : icon ? (
        <SoftIconBadge
          name={icon}
          color={resolvedIconColor}
          backgroundColor={resolvedIconBg}
          size={64}
          iconSize={28}
          shape="squircle"
          shadow
          style={{ marginBottom: 4 }}
        />
      ) : null}
      {title ? (
        <Text
          style={{
            color: theme.text,
            fontSize: 18,
            fontWeight: '600',
            lineHeight: 24,
            textAlign: 'center',
          }}>
          {title}
        </Text>
      ) : null}
      {message ? (
        <Text
          selectable
          style={{
            color: theme.muted,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
            maxWidth: 300,
          }}>
          {message}
        </Text>
      ) : null}
      {action || secondaryAction ? (
        <View style={{ marginTop: 8, gap: 8, alignSelf: 'stretch', maxWidth: 260, width: '100%' }}>
          {action ? (
            <Button label={action.label} onPress={action.onPress} variant="primary" />
          ) : null}
          {secondaryAction ? (
            <Button
              label={secondaryAction.label}
              onPress={secondaryAction.onPress}
              variant="secondary"
            />
          ) : null}
        </View>
      ) : null}
    </View>
  )
}
