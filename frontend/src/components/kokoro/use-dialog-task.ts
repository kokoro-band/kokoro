import { useState } from "react"

import { errorMessage } from "@/lib/error-message"

export function useDialogTask(
  open: boolean,
  fallback: string,
  onOpen?: () => void
) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setFailure(null)
      onOpen?.()
    }
  }

  async function run(task: () => Promise<unknown>) {
    if (busy) return false
    setBusy(true)
    try {
      await task()
      return true
    } catch (cause) {
      setFailure(errorMessage(cause, fallback))
      return false
    } finally {
      setBusy(false)
    }
  }

  return { busy, failure, clearFailure: () => setFailure(null), run }
}
