import { useEffect, useState } from "react"

export function useObjectUrl(blob: Blob | null) {
  const [entry, setEntry] = useState<{ blob: Blob; url: string } | null>(null)
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    let active = true
    queueMicrotask(() => {
      if (active) setEntry({ blob, url })
    })
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [blob])
  return entry?.blob === blob ? entry.url : null
}
