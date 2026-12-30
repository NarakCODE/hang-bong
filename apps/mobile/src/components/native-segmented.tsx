import { Pressable, Text, View } from 'react-native'

import { useTheme } from '@/lib/theme'

export type SegmentedOption<T extends string> = {
  value: T
  label: string
}

export function NativeSegmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SegmentedOption<T>[]
  value: T
  onChange: (next: T) => void
}) {
  const theme = useTheme()
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: theme.chip,
        borderRadius: 10,
        borderCurve: 'continuous',
        padding: 3,
        gap: 3,
      }}>
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <Pressable
            key={opt.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.value)}
            style={{
              flex: 1,
              minHeight: 34,
              borderRadius: 8,
              borderCurve: 'continuous',
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? theme.card : 'transparent',
            }}>
            <Text
              style={{
                color: active ? theme.text : theme.muted,
                fontSize: 14,
                fontWeight: active ? '600' : '500',
              }}>
              {opt.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}
