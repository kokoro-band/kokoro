import { describe, expect, it } from "vite-plus/test"

import { guideSections } from "@/features/help/guide-sections"

describe("guide section for 추천 도우미", () => {
  it("explains the page and links to it", () => {
    const assistant = guideSections.find(({ id }) => id === "assistant")
    expect(assistant?.links?.map(({ route }) => route)).toContainEqual({
      name: "assistant",
      tab: "general",
    })
    expect(JSON.stringify(assistant)).toContain("규칙 기반")
    expect(guideSections.some(({ id }) => id === "requests")).toBe(false)
  })
})
