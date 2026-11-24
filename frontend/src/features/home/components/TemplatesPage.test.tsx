// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { parseRoute } from "@/lib/hash-route"
import { designTemplates, searchTemplates } from "../templates"
import { emptyTemplateFilters } from "../types"
import { listWorkspace } from "../workspace-store"
import { TemplatesPage } from "./TemplatesPage"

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
  sessionStorage.clear()
  history.replaceState(null, "", "#/templates")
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

async function renderTemplates(hash = "#/templates") {
  const client = new QueryClient()
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    client.clear()
    container.remove()
  })
  const route = parseRoute(hash)
  if (route.name !== "templates") throw new Error(hash)
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <SnackbarProvider>
          <TemplatesPage route={route} />
        </SnackbarProvider>
      </QueryClientProvider>
    )
  )
  await flush()
  return container
}

function button(root: ParentNode, name: string) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) =>
      (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
  )
}

function count(container: HTMLElement) {
  return container.querySelector('[role="status"]')?.textContent
}

async function type(input: HTMLInputElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )!.set!.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
  await flush()
}

describe("TemplatesPage", () => {
  it("counts results as the search narrows and shows a reset empty state", async () => {
    const container = await renderTemplates()
    expect(container.querySelector("h1")?.textContent).toBe("템플릿")
    expect(count(container)).toBe(`템플릿 ${designTemplates.length}개`)
    expect(container.querySelectorAll("article")).toHaveLength(
      designTemplates.length
    )

    const search = container.querySelector<HTMLInputElement>(
      'input[type="search"]'
    )!
    await type(search, "원룸 미니멀")
    const expected = searchTemplates(designTemplates, {
      query: "원룸 미니멀",
      filters: emptyTemplateFilters,
      space: "전체",
      sort: "recommended",
    })
    expect(expected.length).toBeGreaterThan(0)
    expect(count(container)).toBe(`템플릿 ${expected.length}개`)

    await type(search, "존재하지않는단어")
    expect(count(container)).toBe("템플릿 0개")
    expect(container.textContent).toContain("조건에 맞는 템플릿이 없어요")
    await act(async () => button(container, "조건 초기화")!.click())
    await flush()
    expect(search.value).toBe("")
    expect(count(container)).toBe(`템플릿 ${designTemplates.length}개`)
  })

  it("focuses the search with /", async () => {
    const container = await renderTemplates()
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: "/", bubbles: true })
      )
    })
    expect(document.activeElement).toBe(
      container.querySelector('input[type="search"]')
    )
  })

  it("filters by household and shows removable active filter chips", async () => {
    const container = await renderTemplates()
    await act(async () => button(container, "필터")!.click())
    await flush()
    const panel = container.querySelector<HTMLElement>(
      '[aria-label="템플릿 필터"]'
    )!
    expect(
      [...panel.querySelectorAll("fieldset legend")].map(
        (node) => node.textContent
      )
    ).toEqual(["가족형태", "방 개수", "인테리어 스타일", "주거형태"])
    const single = [...panel.querySelectorAll("label")].find(
      (node) => node.textContent?.trim() === "싱글라이프"
    )!
    await act(async () => single.click())
    await flush()

    const expected = searchTemplates(designTemplates, {
      query: "",
      filters: { ...emptyTemplateFilters, households: ["싱글라이프"] },
      space: "전체",
      sort: "recommended",
    })
    expect(count(container)).toBe(`템플릿 ${expected.length}개`)
    expect(button(container, "필터 1개 적용됨")).toBeDefined()

    await act(async () => button(container, "싱글라이프 필터 해제")!.click())
    await flush()
    expect(count(container)).toBe(`템플릿 ${designTemplates.length}개`)
  })

  it("narrows by space tab", async () => {
    const container = await renderTemplates()
    const tab = [...container.querySelectorAll('[role="tab"]')].find(
      (node) => node.textContent?.trim() === "서재"
    ) as HTMLElement
    await act(async () => tab.click())
    await flush()
    const expected = designTemplates.filter(
      (template) => template.space === "서재"
    )
    expect(count(container)).toBe(`템플릿 ${expected.length}개`)
  })

  it("opens a template detail and creates a new project from it", async () => {
    const template = designTemplates[0]
    history.replaceState(null, "", `#/templates/${template.id}`)
    await renderTemplates(`#/templates/${template.id}`)
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    expect(dialog.textContent).toContain(template.title)
    expect(dialog.textContent).toContain("새 프로젝트로 만들어요")
    expect(dialog.querySelectorAll("ul.template-furniture li")).toHaveLength(
      template.furniture.length
    )
    expect(
      dialog.querySelector<HTMLInputElement>('input[name="project-name"]')
        ?.value
    ).toBe(template.title)

    await act(async () =>
      button(dialog, "이 템플릿으로 새 프로젝트 만들기")!.click()
    )
    await flush()

    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].furniture).toHaveLength(template.furniture.length)
    expect(projects[0].meta.origin).toEqual({
      kind: "template",
      templateId: template.id,
      label: template.title,
    })
    expect(window.location.hash).toBe(`#/project/${projects[0].id}`)
  })

  it("closing the detail returns to the gallery", async () => {
    const template = designTemplates[1]
    history.replaceState(null, "", `#/templates/${template.id}`)
    await renderTemplates(`#/templates/${template.id}`)
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]')!
    await act(async () => button(dialog, "닫기")!.click())
    expect(window.location.hash).toBe("#/templates")
  })
})
