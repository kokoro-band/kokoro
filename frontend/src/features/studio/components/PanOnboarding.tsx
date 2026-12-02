import { useState, type KeyboardEvent } from "react"
import { IconXmarkLine } from "@karrotmarket/react-monochrome-icon"
import { Icon } from "@seed-design/react"

const dismissedKey = "kokoro-pan-tip-v1"

export function PanOnboarding({ mode }: { mode: "2d" | "3d" }) {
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
      <p className="pan-onboarding-mouse">
        <kbd aria-label="Command">⌘</kbd> 또는 <kbd>Shift</kbd>를 누르고 끌면
        화면이 이동해요.
        {mode === "3d" && (
          <>
            <br />
            <kbd>Ctrl</kbd>을 누르고 끌면 시점이 회전해요.
          </>
        )}
      </p>
      <p className="pan-onboarding-touch">
        화면을 옮기려면 ‘화면 이동’을 고르고 한 손가락으로 끌어보세요.
      </p>
      <button
        type="button"
        aria-label="화면 이동 안내 닫기"
        onKeyDown={handleKey}
        onClick={(event) => dismiss(event.currentTarget)}
      >
        <Icon svg={<IconXmarkLine />} size="x4" aria-hidden />
      </button>
    </aside>
  )
}
