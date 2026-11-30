import { useEffect, useRef, useState } from "react"
import { ActionButton } from "@seed-design/react"
import { Type } from "@/components/kokoro/Type"
import { minSideCm, maxSideCm } from "../photo-measure"
import type { FurnitureSize } from "../types"
import { MeterField } from "./MeterField"

const sides = [
  ["width", "가구 가로"],
  ["depth", "가구 깊이"],
  ["height", "가구 높이"],
] as const

export function FurnitureSizeEditor({
  size,
  onApply,
}: {
  size: FurnitureSize
  onApply: (size: FurnitureSize) => string | null
}) {
  const [draft, setDraft] = useState<FurnitureSize | null>(null)
  const [error, setError] = useState("")
  const trigger = useRef<HTMLButtonElement>(null)
  const section = useRef<HTMLElement>(null)
  const editing = draft !== null
  useEffect(
    function focusSizeField() {
      if (editing) section.current?.querySelector("input")?.focus()
    },
    [editing]
  )

  function close() {
    setDraft(null)
    setError("")
    requestAnimationFrame(() => trigger.current?.focus())
  }
  if (!draft)
    return (
      <ActionButton
        ref={trigger}
        size="small"
        variant="neutralWeak"
        onClick={() => setDraft({ ...size })}
      >
        치수 수정
      </ActionButton>
    )
  const invalid = sides.some(([side]) => !Number.isFinite(draft[side]))
  return (
    <section
      ref={section}
      aria-label="사진 가구 치수"
      className="inspector-section"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation()
          close()
        }
      }}
    >
      <Type variant="heading" as="h3">
        가구 치수
      </Type>
      <div className="field-stack">
        {sides.map(([side, label]) => (
          <MeterField
            key={side}
            label={label}
            suffix="cm"
            min={minSideCm}
            max={maxSideCm}
            step={1}
            precision={0}
            value={Math.round(
              (Number.isFinite(draft[side]) ? draft[side] : size[side]) * 100
            )}
            onDraftChange={(cm) => {
              setError("")
              setDraft({ ...draft, [side]: cm === null ? NaN : cm / 100 })
            }}
          />
        ))}
      </div>
      {(invalid || error) && (
        <Type as="p" variant="description" role="alert">
          {invalid
            ? `각 치수는 ${minSideCm}~${maxSideCm}cm로 입력해 주세요.`
            : error}
        </Type>
      )}
      <div className="field-pair">
        <ActionButton size="small" variant="neutralWeak" onClick={close}>
          취소
        </ActionButton>
        <ActionButton
          size="small"
          variant="brandSolid"
          disabled={invalid}
          onClick={() => {
            const problem = onApply(draft)
            if (problem) setError(problem)
            else close()
          }}
        >
          치수 적용
        </ActionButton>
      </div>
    </section>
  )
}
