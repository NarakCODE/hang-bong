import { Color } from 'expo-router'
import { Platform, useColorScheme, type ColorValue } from 'react-native'

export type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red'

export type Palette = {
  background: ColorValue
  groupedBackground: ColorValue
  card: ColorValue
  chip: ColorValue
  text: ColorValue
  muted: ColorValue
  border: ColorValue
  accent: ColorValue
  onAccent: string
  systemRed: ColorValue
  systemGreen: ColorValue
  systemOrange: ColorValue
  nav: {
    primary: string
    background: string
    card: string
    text: string
    border: string
  }
  tones: Record<Tone, { bg: string; fg: string }>
}

const lightTones: Record<Tone, { bg: string; fg: string }> = {
  gray: { bg: '#e5e5ea', fg: '#3a3a3c' },
  blue: { bg: '#e1f0ff', fg: '#007aff' },
  green: { bg: '#dff6e7', fg: '#1e7e34' },
  amber: { bg: '#fff1d6', fg: '#a15c00' },
  red: { bg: '#ffe5e5', fg: '#d70015' },
}

const darkTones: Record<Tone, { bg: string; fg: string }> = {
  gray: { bg: '#2c2c2e', fg: '#d1d1d6' },
  blue: { bg: '#0e2a4a', fg: '#409cff' },
  green: { bg: '#113320', fg: '#30d158' },
  amber: { bg: '#3a2a0a', fg: '#ffd60a' },
  red: { bg: '#3f1517', fg: '#ff453a' },
}

function buildPalette(isDark: boolean): Palette {
  return {
    background: Platform.select({
      ios: Color.ios.systemBackground,
      android: Color.android.dynamic.surface,
      default: isDark ? '#000000' : '#ffffff',
    })!,
    groupedBackground: Platform.select({
      ios: Color.ios.systemGroupedBackground,
      android: Color.android.dynamic.surfaceContainerLow,
      default: isDark ? '#000000' : '#f2f2f7',
    })!,
    card: Platform.select({
      ios: Color.ios.secondarySystemGroupedBackground,
      android: Color.android.dynamic.surfaceContainerHigh,
      default: isDark ? '#1c1c1e' : '#ffffff',
    })!,
    chip: Platform.select({
      ios: Color.ios.tertiarySystemFill,
      android: Color.android.dynamic.surfaceVariant,
      default: isDark ? '#2c2c2e' : '#e5e5ea',
    })!,
    text: Platform.select({
      ios: Color.ios.label,
      android: Color.android.dynamic.onSurface,
      default: isDark ? '#ffffff' : '#000000',
    })!,
    muted: Platform.select({
      ios: Color.ios.secondaryLabel,
      android: Color.android.dynamic.onSurfaceVariant,
      default: isDark ? '#8e8e93' : '#6c6c70',
    })!,
    border: Platform.select({
      ios: Color.ios.separator,
      android: Color.android.dynamic.outlineVariant,
      default: isDark ? '#38383a' : '#c6c6c8',
    })!,
    accent: Platform.select({
      ios: Color.ios.systemBlue,
      android: Color.android.dynamic.primary,
      default: isDark ? '#0a84ff' : '#007aff',
    })!,
    onAccent: '#ffffff',
    systemRed: Platform.select({
      ios: Color.ios.systemRed,
      android: Color.android.dynamic.error,
      default: isDark ? '#ff453a' : '#ff3b30',
    })!,
    systemGreen: Platform.select({
      ios: Color.ios.systemGreen,
      default: isDark ? '#30d158' : '#34c759',
    })!,
    systemOrange: Platform.select({
      ios: Color.ios.systemOrange,
      default: isDark ? '#ff9f0a' : '#ff9500',
    })!,
    nav: isDark
      ? {
          primary: '#0a84ff',
          background: '#000000',
          card: '#1c1c1e',
          text: '#ffffff',
          border: '#38383a',
        }
      : {
          primary: '#007aff',
          background: '#f2f2f7',
          card: '#ffffff',
          text: '#000000',
          border: '#c6c6c8',
        },
    tones: isDark ? darkTones : lightTones,
  }
}

export function useTheme(): Palette {
  return buildPalette(useColorScheme() === 'dark')
}
