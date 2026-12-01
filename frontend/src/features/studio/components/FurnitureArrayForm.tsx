import { useEffect, useRef, useState } from "react"
import { ActionButton } from "@seed-design/react"
import { Type } from "@/components/kokoro/Type"
import type { FurnitureArray } from "../furniture-motion"

export function FurnitureArrayForm({
  name,
  onApply,
  onClose,
}: {
  name: string
  onApply: (options: FurnitureArray) => string | null
  onClose: () => void
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [error, setError] = useState("")
  useEffect(function focusArrayForm() {
    heading.current?.focus()
  }, [])
  return (
    <form
      className="inspector-section furniture-array-form"
      aria-label="가구 배열 배치"
      onChange={() => setError("")}
      onSubmit={(event) => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const result = onApply({
          direction: fields.get("direction") as FurnitureArray["direction"],
          count: Number(fields.get("count")),
          gapCm: Number(fields.get("gap")),
        })
        if (result) setError(result)
        else onClose()
      }}
    >
      <h3 tabIndex={-1} ref={heading}>
        {name} 배열 배치
      </h3>
      <label>
        도면 기준 방향
        <select name="direction" defaultValue="right">
          <option value="right">오른쪽</option>
          <option value="left">왼쪽</option>
          <option value="down">아래쪽</option>
          <option value="up">위쪽</option>
        </select>
      </label>
      <div className="field-pair">
        <label>
          추가할 개수
          <input
            aria-label="추가할 개수"
            name="count"
            type="number"
            min="1"
            step="1"
            defaultValue="2"
            required
          />
        </label>
        <label>
          가구 사이 여백 (cm)
          <input
            aria-label="가구 사이 여백 (cm)"
            name="gap"
            type="number"
            min="0"
            step="any"
            defaultValue="20"
            required
          />
        </label>
      </div>
      {error && (
        <Type as="p" variant="description" role="alert">
          {error}
        </Type>
      )}
      <div className="field-pair">
        <ActionButton
          type="button"
          variant="neutralWeak"
          size="medium"
          onClick={onClose}
          aria-label="배열 취소"
        >
          취소
        </ActionButton>
        <ActionButton type="submit" variant="brandSolid" size="medium">
          배열 적용
        </ActionButton>
      </div>
    </form>
  )
}
