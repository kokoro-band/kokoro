import { useEffect, useRef, useState } from "react"
import { ActionButton } from "@seed-design/react"
import { Type } from "@/components/kokoro/Type"
import { minSideCm, maxSideCm } from "../photo-measure"
import { rankPhotoFurnitureModels } from "../photo-furniture-model"
import type { Furniture, FurnitureSize } from "../types"
import { MeterField } from "./MeterField"
import { PhotoAppearancePicker } from "./PhotoAppearancePicker"

const sides = [
  ["width", "가구 가로"],
  ["depth", "가구 깊이"],
  ["height", "가구 높이"],
] as const

export function FurnitureSizeEditor({
  size,
  category,
  modelCatalogId,
  onApply,
}: {
  size: FurnitureSize
  category: Furniture["category"]
  modelCatalogId?: string
  onApply: (size: FurnitureSize, modelCatalogId?: string) => string | null
}) {
  const [draft, setDraft] = useState<{
    size: FurnitureSize
    modelCatalogId?: string
  } | null>(null)
  const [error, setError] = useState("")
  const trigger = useRef<HTMLButtonElement>(null)
  const section = useRef<HTMLElement>(null)
  const editing = draft !== null
  const invalid =
    draft !== null && sides.some(([side]) => !Number.isFinite(draft.size[side]))
  const candidates = rankPhotoFurnitureModels(
    category,
    draft && !invalid ? draft.size : size
  )
  const selectedId = candidates.find(
    (candidate) =>
      candidate.id === (draft ? draft.modelCatalogId : modelCatalogId)
  )?.id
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
        onClick={() => setDraft({ size, modelCatalogId: selectedId })}
      >
        {candidates.length ? "치수와 외형 수정" : "치수 수정"}
      </ActionButton>
    )
  return (
    <section
      ref={section}
      aria-label="사진 가구 수정"
      className="inspector-section"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation()
          close()
        }
      }}
    >
      <Type variant="heading" as="h3">
        {candidates.length ? "가구 치수와 외형" : "가구 치수"}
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
              (Number.isFinite(draft.size[side])
                ? draft.size[side]
                : size[side]) * 100
            )}
            onDraftChange={(cm) => {
              setError("")
              setDraft({
                ...draft,
                size: { ...draft.size, [side]: cm === null ? NaN : cm / 100 },
              })
            }}
          />
        ))}
      </div>
      {candidates.length > 0 && (
        <PhotoAppearancePicker
          candidates={candidates}
          selectedId={selectedId}
          onSelect={(id) => setDraft({ ...draft, modelCatalogId: id })}
        />
      )}
      {selectedId && (
        <ActionButton
          size="small"
          variant="neutralWeak"
          onClick={() => setDraft({ ...draft, modelCatalogId: undefined })}
        >
          자동 추천 사용
        </ActionButton>
      )}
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
            const problem = onApply(draft.size, selectedId)
            if (problem) setError(problem)
            else close()
          }}
        >
          변경 적용
        </ActionButton>
      </div>
    </section>
  )
}
