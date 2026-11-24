// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { parseStartPrompt, recommendStart } from "../start-prompt"
import { listWorkspace } from "../workspace-store"
import { AiStartDialog } from "./AiStartDialog"

const values = new Map<string, string>()
const cleanups: (() => void)[] = []
beforeEach(() => {
  values.clear()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  history.replaceState(null, "", "#/new/ai")
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
})

async function flush() {
  // React Query delivers results on a zero-delay timer.
  for (let round = 0; round < 3; round++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      for (let i = 0; i < 20; i++) await Promise.resolve()
    })
}

async function renderDialog(onStartPlan = vi.fn()) {
  const client = new QueryClient()
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    client.clear()
    container.remove()
  })
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <SnackbarProvider>
          <AiStartDialog open onClose={() => {}} onStartPlan={onStartPlan} />
        </SnackbarProvider>
      </QueryClientProvider>
    )
  )
  await flush()
  return document.querySelector<HTMLElement>('[role="dialog"]')!
}

function button(root: ParentNode, name: string) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) =>
      (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
  )
}

const prompt = "24평 신혼부부 모던 거실"

describe("AiStartDialog", () => {
  it("says it is rule based and recognizes the signals in an example", async () => {
    const onStartPlan = vi.fn()
    const dialog = await renderDialog(onStartPlan)
    expect(dialog.textContent).toContain(
      "규칙 기반 추천이에요. 입력한 단어로 평면과 템플릿을 골라요."
    )
    expect(button(dialog, "추천 받기")?.disabled).toBe(true)

    await act(async () => button(dialog, prompt)!.click())
    expect(dialog.querySelector("textarea")?.value).toBe(prompt)
    await act(async () => button(dialog, "추천 받기")!.click())
    await flush()

    const signals = [
      ...dialog.querySelectorAll('[aria-label="알아들은 조건"] li'),
    ].map((node) => node.textContent)
    expect(signals).toEqual(["공급 24평", "신혼부부", "모던", "거실"])

    const expected = recommendStart(parseStartPrompt(prompt))
    for (const line of expected.explanation)
      expect(dialog.textContent).toContain(line)
    expect(dialog.textContent).toContain(expected.planType!.name)

    await act(async () => button(dialog, "이 평면으로 시작")!.click())
    expect(onStartPlan).toHaveBeenCalledWith(expected.planType!.id)
  })

  it("applies a recommended template as a new project labeled with the prompt", async () => {
    const dialog = await renderDialog()
    await act(async () => button(dialog, prompt)!.click())
    await act(async () => button(dialog, "추천 받기")!.click())
    await flush()

    const expected = recommendStart(parseStartPrompt(prompt))
    const applies = [...dialog.querySelectorAll("button")].filter(
      (node) => node.textContent?.trim() === "적용하기"
    )
    expect(applies).toHaveLength(Math.min(3, expected.templates.length))
    await act(async () => applies[0].click())
    await flush()

    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].name).toBe(expected.templates[0].title)
    expect(projects[0].furniture).toHaveLength(
      expected.templates[0].furniture.length
    )
    expect(projects[0].meta.origin).toEqual({ kind: "ai", label: prompt })
  })
})
