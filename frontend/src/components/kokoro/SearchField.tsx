import { useEffect, useRef } from "react"
import { IconMagnifyingglassLine } from "@karrotmarket/react-monochrome-icon"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import { isTyping } from "@/lib/is-typing"

export function SearchField({
  label,
  showLabel = false,
  value,
  onValueChange,
  onSubmit,
  placeholder,
  maxLength,
  className,
  slashShortcut = false,
}: {
  label: string
  showLabel?: boolean
  value: string
  onValueChange: (value: string) => void
  onSubmit?: () => void
  placeholder?: string
  maxLength?: number
  className?: string
  slashShortcut?: boolean
}) {
  const ownRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!slashShortcut) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey)
        return
      if (isTyping(event.target) || document.querySelector('[role="dialog"]'))
        return
      if (!ownRef.current) return
      event.preventDefault()
      ownRef.current.focus()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [slashShortcut])

  return (
    <form
      role="search"
      className={["search-field", className].filter(Boolean).join(" ")}
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit?.()
      }}
    >
      <TextField
        label={showLabel ? label : undefined}
        size="medium"
        value={value}
        onValueChange={({ value: next }) => onValueChange(next)}
        prefixIcon={<IconMagnifyingglassLine />}
        suffix={
          slashShortcut && !value ? (
            <kbd className="search-key">/</kbd>
          ) : undefined
        }
      >
        <TextFieldInput
          ref={ownRef}
          type="search"
          aria-label={showLabel ? undefined : label}
          aria-keyshortcuts={slashShortcut ? "/" : undefined}
          placeholder={placeholder}
          maxLength={maxLength}
        />
      </TextField>
    </form>
  )
}
