// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { designTemplates } from "../templates"
import { listWorkspace } from "../workspace-store"
import { NewProjectChooser } from "./NewProjectChooser"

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
  history.replaceState(null, "", "#/new")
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

async function renderChooser(onClose = vi.fn()) {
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
          <NewProjectChooser open onClose={onClose} />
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

describe("NewProjectChooser", () => {
  it("lists every way to start and explains templates create a new project", async () => {
    const dialog = await renderChooser()
    expect(dialog.textContent).toContain("새 프로젝트 시작하기")
    const links = [...dialog.querySelectorAll("a")].map((node) =>
      node.getAttribute("href")
    )
    expect(links).toEqual(
      expect.arrayContaining(["#/new/plan", "#/new/ai", "#/templates"])
    )
    expect(dialog.textContent).toContain("빈 프로젝트에서 직접 그리기")
    expect(dialog.textContent).toContain("프로젝트 가져오기")
    expect(dialog.textContent).toContain("기존 프로젝트는 바뀌지 않아요")
    expect(
      [...dialog.querySelectorAll("button")].filter(
        (node) => node.textContent?.trim() === "적용하기"
      )
    ).toHaveLength(3)
  })

  it("creates a blank project with the typed name", async () => {
    const dialog = await renderChooser()
    await act(async () =>
      button(dialog, "빈 프로젝트에서 직접 그리기")!.click()
    )
    const input = dialog.querySelector<HTMLInputElement>(
      'input[name="project-name"]'
    )!
    expect(input.value).toBe("새 프로젝트")
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!.call(input, "작은 방")
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(async () => input.form!.requestSubmit())
    await flush()

    const { projects } = await listWorkspace()
    expect(projects.map((project) => project.name)).toEqual(["작은 방"])
    expect(projects[0].meta.origin).toEqual({ kind: "blank" })
    expect(window.location.hash).toBe(`#/project/${projects[0].id}`)
  })

  it("applies a featured template as a separate project", async () => {
    const dialog = await renderChooser()
    const apply = [...dialog.querySelectorAll("button")].find(
      (node) => node.textContent?.trim() === "적용하기"
    )!
    const title = apply.closest("li")?.querySelector("h3")?.textContent
    const template = designTemplates.find((entry) => entry.title === title)!
    await act(async () => apply.click())
    await flush()

    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].furniture).toHaveLength(template.furniture.length)
    expect(projects[0].meta.origin).toEqual({
      kind: "template",
      templateId: template.id,
      label: template.title,
    })
  })

  it("reports closing so the page can return home", async () => {
    const onClose = vi.fn()
    const dialog = await renderChooser(onClose)
    await act(async () => button(dialog, "닫기")!.click())
    expect(onClose).toHaveBeenCalled()
  })
})
