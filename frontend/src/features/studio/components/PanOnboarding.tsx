import { useState, type KeyboardEvent } from "react"
import { Move, X } from "lucide-react"

const dismissedKey = "kokoro-pan-tip-v1"

export function PanOnboarding() {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(dismissedKey) !== "1"
    } catch {
      return true
    }
  })

  function dismiss(button: HTMLElement) {
    setOpen(false)
    try {
      localStorage.setItem(dismissedKey, "1")
    } catch {
      // The current editor can still dismiss the tip without device storage.
    }
    button
      .closest(".viewport-cursor-dock")
      ?.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')
      ?.focus({ preventScroll: true })
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "Escape") return
    event.stopPropagation()
    dismiss(event.currentTarget)
  }

  if (!open) return null
  return (
    <aside className="pan-onboarding" role="note" aria-label="화면 이동 안내">
      <Move size={18} aria-hidden="true" />
      <div>
        <strong>가구를 끌어 배치해 보세요</strong>
        <p className="pan-onboarding-mouse">
          화면은 <kbd aria-label="Command">⌘</kbd> 또는 <kbd>Shift</kbd>를 누른
          채 드래그하세요.
        </p>
        <p className="pan-onboarding-touch">
          화면을 옮기려면 ‘화면 이동’을 고르고 한 손가락으로 끌어보세요.
        </p>
      </div>
      <button
        type="button"
        aria-label="화면 이동 안내 닫기"
        onKeyDown={handleKey}
        onClick={(event) => dismiss(event.currentTarget)}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </aside>
  )
}
