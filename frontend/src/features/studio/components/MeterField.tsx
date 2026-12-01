import { useState } from "react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

function clamp(value: number, min: number, max: number, precision: number) {
  const factor = 10 ** precision
  return Math.min(max, Math.max(min, Math.round(value * factor) / factor))
}

/**
 * 소수 한 자리 치수를 입력받는 필드입니다. 입력하는 동안에는 글자를 그대로 두고
 * 포커스를 떠나거나 Enter를 누를 때 값을 확정해서 "4."처럼 쓰는 중간 상태를 지킵니다.
 */
export function MeterField({
  label,
  value,
  min = 0,
  max,
  suffix = "m",
  disabled = false,
  step = 0.1,
  precision = 1,
  onCommit,
  onDraftChange,
}: {
  label: string
  value: number | null
  min?: number
  max: number
  disabled?: boolean
  suffix?: string
  step?: number
  precision?: number
} & (
  | { onCommit: (value: number) => void; onDraftChange?: never }
  | { onDraftChange: (value: number | null) => void; onCommit?: never }
)) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown =
    draft ??
    (value === null ? "" : step >= 1 ? String(value) : value.toFixed(precision))

  function readDraft(raw: string) {
    const parsed = Number(raw.replace(",", "."))
    if (!raw.trim() || !Number.isFinite(parsed)) return null
    if (onDraftChange && (parsed < min || parsed > max)) return null
    return clamp(parsed, min, max, precision)
  }

  function commit() {
    if (draft === null) return
    const next = readDraft(draft)
    if (onDraftChange && next === null) return
    setDraft(null)
    if (next !== null && next !== value) onCommit?.(next)
  }

  return (
    <TextField
      label={label}
      size="medium"
      suffix={suffix}
      value={shown}
      onValueChange={({ value: next }) => {
        setDraft(next)
        onDraftChange?.(readDraft(next))
      }}
    >
      <TextFieldInput
        disabled={disabled}
        inputMode="decimal"
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit()
          if (event.key === "Escape") setDraft(null)
          if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault()
            const base = Number(shown)
            if (!Number.isFinite(base)) return
            const next = clamp(
              base + (event.key === "ArrowUp" ? step : -step),
              min,
              max,
              precision
            )
            setDraft(null)
            if (onCommit) onCommit(next)
            else onDraftChange(next)
          }
        }}
      />
    </TextField>
  )
}
