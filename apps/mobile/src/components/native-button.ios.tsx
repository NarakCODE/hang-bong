import { Host } from '@expo/ui'
import { Button, HStack, ProgressView, Text } from '@expo/ui/swift-ui'
import {
  buttonBorderShape,
  buttonStyle,
  controlSize,
  disabled as disabledMod,
  frame,
} from '@expo/ui/swift-ui/modifiers'
import type { ViewStyle } from 'react-native'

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
  const inactive = Boolean(disabled || pending)
  const swiftStyle =
    variant === 'primary'
      ? 'borderedProminent'
      : variant === 'ghost'
        ? 'borderless'
        : 'bordered'

  return (
    <Host matchContents={{ vertical: true }} style={style}>
      <Button
        testID={testID}
        role={variant === 'danger' ? 'destructive' : 'default'}
        onPress={inactive ? undefined : onPress}
        modifiers={[
          buttonStyle(swiftStyle),
          controlSize('large'),
          buttonBorderShape('roundedRectangle', 12),
          disabledMod(inactive),
        ]}>
        <HStack spacing={8} modifiers={[frame({ maxWidth: Infinity })]}>
          {pending ? <ProgressView /> : <Text>{label}</Text>}
        </HStack>
      </Button>
    </Host>
  )
}
