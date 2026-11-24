import { useState } from "react"
import {
  lengthInputValue,
  parseLengthInput,
} from "@/features/measure/length-input"
import { useLengthUnit } from "@/features/settings/preferences"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

function clamp(value: number, min: number, max: number, precision: number) {
  const factor = 10 ** precision
  return Math.min(max, Math.max(min, Math.round(value * factor) / factor))
}

/**
 * 설정에서 고른 단위로 치수를 입력받습니다. 입력하는 동안에는 글자를 그대로 두고
 * 포커스를 떠나거나 Enter를 누를 때 값을 확정해서 "4."처럼 쓰는 중간 상태를 지킵니다.
 */
export function MeterField({
  label,
  value,
  min = 0,
  max,
  suffix,
  step = 0.1,
  precision = 1,
  inputPrecision = precision,
  disabled,
  onCommit,
}: {
  label: string
  value: number
  min?: number
  max: number
  suffix?: string
  step?: number
  precision?: number
  inputPrecision?: number
  disabled?: boolean
  onCommit: (value: number) => void
}) {
  const preference = useLengthUnit()
  const unit = suffix === undefined ? preference : "m"
  const [draft, setDraft] = useState<{
    text: string
    unit: typeof unit
  } | null>(null)
  const text = draft?.unit === unit ? draft.text : null
  const formatted =
    unit === "m"
      ? step >= 1
        ? String(value)
        : value.toLocaleString("en-US", {
            minimumFractionDigits: precision,
            maximumFractionDigits: inputPrecision,
            useGrouping: false,
          })
      : lengthInputValue(value, unit)
  const shown = text ?? formatted

  function commit() {
    setDraft(null)
    if (text === null || text.trim() === formatted) return
    const parsed = parseLengthInput(text, unit)
    if (!Number.isFinite(parsed)) return
    const next = clamp(parsed, min, max, unit === "m" ? inputPrecision : 3)
    if (next !== value) onCommit(next)
  }

  return (
    <TextField
      label={label}
      size="medium"
      disabled={disabled}
      suffix={suffix ?? (unit === "ft-in" ? undefined : unit)}
      value={shown}
      onValueChange={({ value: next }) => setDraft({ text: next, unit })}
    >
      <TextFieldInput
        inputMode={unit === "ft-in" ? "text" : "decimal"}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit()
          if (event.key === "Escape") setDraft(null)
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault()
            const base = text === null ? value : parseLengthInput(text, unit)
            if (!Number.isFinite(base)) return
            const next = clamp(
              base + (event.key === "ArrowUp" ? step : -step),
              min,
              max,
              unit === "m" ? inputPrecision : 3
            )
            setDraft(null)
            onCommit(next)
          }
        }}
      />
    </TextField>
  )
}
