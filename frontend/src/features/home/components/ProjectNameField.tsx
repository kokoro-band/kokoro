import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import {
  maxProjectNameGraphemes,
  maxProjectNameLength,
  projectNameError,
} from "@/features/studio/input-limits"

export function ProjectNameField({
  value,
  onChange,
  autoFocus,
}: {
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
}) {
  const error = projectNameError(value)
  return (
    <TextField
      label="프로젝트 이름"
      size="medium"
      value={value}
      onValueChange={({ value }) => onChange(value)}
      maxGraphemeCount={maxProjectNameGraphemes}
      invalid={Boolean(error)}
      errorMessage={error ?? undefined}
      required
    >
      <TextFieldInput
        name="project-name"
        maxLength={maxProjectNameLength}
        autoFocus={autoFocus}
      />
    </TextField>
  )
}
