import { ActionButton } from "@seed-design/react"
import { useCallback, useRef, useState } from "react"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import { Type } from "@/components/kokoro/Type"
import type { SavedView } from "./render-store"

export function SavedCameraViews({
  views,
  pending,
  onSave,
  onApply,
  onRename,
  onDelete,
}: {
  views: SavedView[]
  pending: boolean
  onSave: () => void
  onApply: (view: SavedView) => void
  onRename: (view: SavedView, name: string) => Promise<boolean>
  onDelete: (view: SavedView) => Promise<boolean>
}) {
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(
    null
  )
  const saveButton = useRef<HTMLButtonElement>(null)
  const focusInput = useCallback((node: HTMLInputElement | null) => {
    node?.focus()
  }, [])

  function returnFocus() {
    requestAnimationFrame(() => saveButton.current?.focus())
  }

  function finishEditing() {
    setEditing(null)
    returnFocus()
  }

  return (
    <fieldset className="render-section" disabled={pending}>
      <legend>
        <Type variant="heading">저장 뷰</Type>
      </legend>
      <div className="render-options">
        <ActionButton
          aria-keyshortcuts="Control+C Meta+C"
          size="small"
          variant="neutralWeak"
          ref={saveButton}
          onClick={onSave}
        >
          현재 뷰 저장
        </ActionButton>
        <kbd>
          <Type variant="caption">Ctrl+C</Type>
        </kbd>
      </div>
      {views.length > 0 && (
        <ul className="render-saved-views">
          {views.map((view) => (
            <li key={view.id}>
              {editing?.id === view.id ? (
                <form
                  className="render-fields"
                  onSubmit={async (event) => {
                    event.preventDefault()
                    if (await onRename(view, editing.name)) finishEditing()
                  }}
                >
                  <TextField
                    label="저장 뷰 이름"
                    size="medium"
                    value={editing.name}
                    onValueChange={({ value }) =>
                      setEditing({ id: view.id, name: value })
                    }
                  >
                    <TextFieldInput
                      ref={focusInput}
                      aria-label="저장 뷰 이름"
                    />
                  </TextField>
                  <div className="render-options">
                    <ActionButton
                      size="small"
                      variant="neutralSolid"
                      type="submit"
                      disabled={!editing.name.trim()}
                    >
                      이름 저장
                    </ActionButton>
                    <ActionButton
                      size="small"
                      variant="ghost"
                      onClick={finishEditing}
                    >
                      취소
                    </ActionButton>
                  </div>
                </form>
              ) : (
                <>
                  <Type as="p" variant="label" className="render-view-name">
                    {view.name}
                  </Type>
                  <div className="render-options">
                    <ActionButton
                      aria-label={`${view.name} 불러오기`}
                      size="small"
                      variant="neutralWeak"
                      onClick={() => onApply(view)}
                    >
                      불러오기
                    </ActionButton>
                    <ActionButton
                      aria-label={`${view.name} 이름 바꾸기`}
                      size="small"
                      variant="ghost"
                      onClick={() =>
                        setEditing({ id: view.id, name: view.name })
                      }
                    >
                      이름 바꾸기
                    </ActionButton>
                    <ActionButton
                      aria-label={`${view.name} 삭제`}
                      size="small"
                      variant="ghost"
                      onClick={async () => {
                        if (await onDelete(view)) returnFocus()
                      }}
                    >
                      삭제
                    </ActionButton>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  )
}
