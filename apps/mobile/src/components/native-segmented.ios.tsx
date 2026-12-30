import { Host } from '@expo/ui'
import { Picker, Text } from '@expo/ui/swift-ui'
import { pickerStyle, tag } from '@expo/ui/swift-ui/modifiers'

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
  return (
    <Host matchContents={{ vertical: true }}>
      <Picker
        selection={value}
        onSelectionChange={(next) => {
          if (typeof next === 'string') onChange(next as T)
        }}
        modifiers={[pickerStyle('segmented')]}>
        {options.map((opt) => (
          <Text key={opt.value} modifiers={[tag(opt.value)]}>
            {opt.label}
          </Text>
        ))}
      </Picker>
    </Host>
  )
}
