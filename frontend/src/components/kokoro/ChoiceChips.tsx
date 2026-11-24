import { useId } from "react"
import { Chip } from "@seed-design/react"

import { Type } from "./Type"

export type ChoiceOption<T extends string> = { value: T; label: string }

function asOptions<T extends string>(
  options: readonly (T | ChoiceOption<T>)[]
): ChoiceOption<T>[] {
  return options.map((option) =>
    typeof option === "string" ? { value: option, label: option } : option
  )
}

export function ChoiceChips<T extends string>({
  label,
  description,
  options,
  value,
  onValueChange,
}: {
  label: string
  description?: string
  options: readonly (T | ChoiceOption<T>)[]
  value: T | null
  onValueChange: (value: T | null) => void
}) {
  const id = useId()
  return (
    <div
      className="choice-chips"
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={description ? `${id}-description` : undefined}
    >
      <Type variant="label" as="span" id={`${id}-label`}>
        {label}
      </Type>
      {description && (
        <Type variant="caption" as="span" id={`${id}-description`}>
          {description}
        </Type>
      )}
      <div className="choice-chips-list">
        {asOptions(options).map((option) => {
          const checked = option.value === value
          const state = checked ? { "data-checked": "" } : {}
          return (
            <Chip.Root
              key={option.value}
              type="button"
              variant="outlineStrong"
              size="medium"
              aria-pressed={checked}
              {...state}
              onClick={() => onValueChange(checked ? null : option.value)}
            >
              <Chip.Label {...state}>{option.label}</Chip.Label>
            </Chip.Root>
          )
        })}
      </div>
    </div>
  )
}
