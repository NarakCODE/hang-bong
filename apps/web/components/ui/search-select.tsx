"use client"

import * as React from "react"

import {
  ComboBox,
  ComboBoxItem,
  type ComboBoxProps,
} from "@workspace/ui/components/base/combobox/combobox"

export interface SearchSelectOption {
  id: string
  /** Text shown in the field once picked. Searched too. */
  label: string
  /** Other text that finds this option, such as its Khmer name. */
  keywords?: readonly (string | null | undefined)[]
  /** Row content, when it shows more than the label. */
  content?: React.ReactNode
}

/** BoardUI's ComboBox for picking one option from a list by typing. */
export function SearchSelect({
  options,
  value,
  onChange,
  ...props
}: Omit<
  ComboBoxProps<SearchSelectOption>,
  | "children"
  | "items"
  | "defaultItems"
  | "defaultFilter"
  | "value"
  | "defaultValue"
  | "onChange"
  | "selectedKey"
  | "onSelectionChange"
  | "selectionMode"
> & {
  options: readonly SearchSelectOption[]
  value: string | null
  /** Runs only for a different option. Emptying the text keeps the current one. */
  onChange: (id: string) => void
}) {
  const searchText = React.useMemo(
    () =>
      new Map(
        options.map((option) => [
          option.label,
          [option.label, ...(option.keywords ?? [])]
            .filter(Boolean)
            .join(" ")
            .toLowerCase(),
        ])
      ),
    [options]
  )

  return (
    <ComboBox<SearchSelectOption>
      menuTrigger="focus"
      {...props}
      defaultItems={options}
      defaultFilter={(text, input) =>
        (searchText.get(text) ?? text.toLowerCase()).includes(
          input.trim().toLowerCase()
        )
      }
      value={value}
      onChange={(key) => {
        if (key != null && key !== value) onChange(String(key))
      }}
    >
      {(option) => (
        <ComboBoxItem id={option.id} textValue={option.label}>
          {option.content ?? option.label}
        </ComboBoxItem>
      )}
    </ComboBox>
  )
}
