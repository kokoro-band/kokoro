import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectRoot,
  SelectTrigger,
} from "seed-design/ui/select"

export type SelectOption<T extends string> = { value: T; label: string }

export function SelectField<T extends string>({
  label,
  showLabel = true,
  value,
  options,
  onValueChange,
  description,
  disabled,
  className,
}: {
  label: string
  showLabel?: boolean
  value: T
  options: readonly SelectOption<T>[]
  onValueChange: (value: T) => void
  description?: string
  disabled?: boolean
  className?: string
}) {
  return (
    <div className={["select-field", className].filter(Boolean).join(" ")}>
      <SelectRoot
        label={showLabel ? label : undefined}
        description={description}
        size="medium"
        disabled={disabled}
        value={[value]}
        onValueChange={([next]) => {
          const option = options.find((entry) => entry.value === next)
          if (option) onValueChange(option.value)
        }}
        hiddenSelectProps={{ "aria-label": label }}
      >
        <SelectTrigger
          className="select-field-trigger"
          aria-label={showLabel ? undefined : label}
        />
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                label={option.label}
              />
            ))}
          </SelectGroup>
        </SelectContent>
      </SelectRoot>
    </div>
  )
}
