// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vite-plus/test"

import {
  assistantDraftKey,
  takeAssistantDraft,
  writeAssistantDraft,
} from "./draft"

beforeEach(() => sessionStorage.clear())

describe("assistant draft hand-off", () => {
  it("is read once by the project it was written for", () => {
    writeAssistantDraft("p-1", "소파를 창가로 옮겨줘")
    expect(takeAssistantDraft("p-1")).toBe("소파를 창가로 옮겨줘")
    expect(takeAssistantDraft("p-1")).toBe("")
  })

  it("is ignored and cleared by another project", () => {
    writeAssistantDraft("p-1", "의자를 회전해줘")
    expect(takeAssistantDraft("p-2")).toBe("")
    expect(sessionStorage.getItem(assistantDraftKey)).toBeNull()
  })

  it("ignores malformed values", () => {
    sessionStorage.setItem(assistantDraftKey, "{oops")
    expect(takeAssistantDraft("p-1")).toBe("")
    sessionStorage.setItem(
      assistantDraftKey,
      JSON.stringify({ projectId: "p-1", text: 3 })
    )
    expect(takeAssistantDraft("p-1")).toBe("")
  })
})
