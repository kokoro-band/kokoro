import type { Ref } from "react"

/**
 * 버튼이 대신 여는 숨은 파일 입력입니다. 같은 파일을 다시 골라도 동작하도록
 * 고른 뒤 값을 비웁니다.
 */
export function FileInput({
  inputRef,
  accept,
  label,
  onFile,
}: {
  inputRef: Ref<HTMLInputElement>
  accept: string
  label: string
  onFile: (file: File | undefined) => void
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      accept={accept}
      hidden
      tabIndex={-1}
      aria-label={label}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ""
        onFile(file)
      }}
    />
  )
}
