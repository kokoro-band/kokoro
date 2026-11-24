import { maxChatLength } from "@/features/studio/input-limits"

export const assistantDraftKey = "kokoro-assistant-draft"

export function writeAssistantDraft(projectId: string, text: string) {
  try {
    sessionStorage.setItem(
      assistantDraftKey,
      JSON.stringify({ projectId, text: text.slice(0, maxChatLength) })
    )
    return true
  } catch {
    return false
  }
}

function parse(raw: string | null) {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return null
    const { projectId, text } = value as Record<string, unknown>
    return typeof projectId === "string" && typeof text === "string"
      ? { projectId, text: text.slice(0, maxChatLength) }
      : null
  } catch {
    return null
  }
}

export function takeAssistantDraft(projectId: string) {
  try {
    const draft = parse(sessionStorage.getItem(assistantDraftKey))
    sessionStorage.removeItem(assistantDraftKey)
    return draft?.projectId === projectId ? draft.text : ""
  } catch {
    return ""
  }
}
