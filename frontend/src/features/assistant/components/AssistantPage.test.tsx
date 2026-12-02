// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  flush,
  mount,
  stubStorage,
} from "@/features/home/components/projects-test-harness"
import {
  createWorkspaceProject,
  listWorkspace,
} from "@/features/home/workspace-store"
import { assistantDraftKey } from "../draft"
import { AssistantPage } from "./AssistantPage"

vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "local"))

let view: ReturnType<typeof mount> | null = null
beforeEach(() => {
  stubStorage()
  sessionStorage.clear()
  history.replaceState(null, "", "#/assistant")
})
afterEach(() => {
  view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

function field<T extends HTMLElement>(label: string) {
  const node = document.querySelector<T>(`[aria-label="${label}"]`)
  if (node) return node
  const labelled = [...document.querySelectorAll("label")].find((entry) =>
    entry.textContent?.trim().startsWith(label)
  )
  const control = labelled?.htmlFor
    ? document.getElementById(labelled.htmlFor)
    : labelled?.querySelector("input,select,textarea")
  expect(control, label).toBeTruthy()
  return control as T
}

async function setValue(label: string, value: string) {
  const node = field<
    HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
  >(label)
  act(() => {
    Reflect.set(Object.getPrototypeOf(node), "value", value, node)
    node.dispatchEvent(
      new Event(node instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      })
    )
  })
  await flush()
}

describe("AssistantPage 일반", () => {
  it("hides the budget until at least one condition is chosen", async () => {
    view = mount(<AssistantPage tab="general" />)
    await flush()
    expect(view.text()).not.toContain("예상 예산 범위")
    await view.click("거실")
    expect(view.text()).toContain("예상 예산 범위")
  })

  it("turns a brief into labeled rule-based recommendations", async () => {
    view = mount(<AssistantPage tab="general" />)
    await flush()
    await view.click("미니멀")
    await view.click("거실")
    await setValue("평수", "34")
    const text = view.text()
    expect(text).toContain("규칙 기반 추천이에요")
    expect(text).toContain("84A")
    expect(text).toMatch(/예상 예산 범위₩[\d,]+ ~ ₩[\d,]+/)
    expect(text).toContain("내추럴 오크")
    expect(
      document.querySelector('[aria-label="추천 템플릿"] li')?.textContent
    ).toContain("거실")
  })

  it("toggles a condition chip off when pressed again", async () => {
    view = mount(<AssistantPage tab="general" />)
    await flush()
    await view.click("미니멀")
    expect(view.find("미니멀")?.getAttribute("aria-pressed")).toBe("true")
    expect(
      document.querySelector('[aria-label="알아들은 조건"]')?.textContent
    ).toContain("미니멀")
    await view.click("미니멀")
    expect(view.find("미니멀")?.getAttribute("aria-pressed")).toBe("false")
  })

  it("starts a new project from a recommended template", async () => {
    view = mount(<AssistantPage tab="general" />)
    await flush()
    await view.click("모던")
    await view.click("이 템플릿으로 시작")
    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].meta.origin.kind).toBe("ai")
    expect(projects[0].furniture.length).toBeGreaterThan(0)
    expect(location.hash).toBe(`#/project/${projects[0].id}`)
  })

  it("starts a new project from the recommended plan", async () => {
    view = mount(<AssistantPage tab="general" />)
    await flush()
    await setValue("평수", "34")
    await view.click("이 평면으로 시작")
    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].meta.origin).toEqual({
      kind: "ai",
      label: expect.stringContaining("84A"),
    })
    expect(projects[0].furniture).toEqual([])
    expect(projects[0].stats.roomCount).toBeGreaterThan(0)
  })
})

describe("AssistantPage 전문가", () => {
  it("hands the typed request to the chosen project's editor", async () => {
    const project = await createWorkspaceProject({
      name: "우리 집",
      origin: { kind: "blank" },
    })
    view = mount(<AssistantPage tab="expert" />)
    await flush()
    await setValue("프로젝트", project.id)
    await setValue("배치 요청", "소파를 창가로 옮겨줘")
    await view.click("배치 화면에서 이어서 요청")
    expect(JSON.parse(sessionStorage.getItem(assistantDraftKey) ?? "")).toEqual(
      { projectId: project.id, text: "소파를 창가로 옮겨줘" }
    )
    expect(location.hash).toBe(`#/project/${project.id}`)
  })

  it("asks for a project before handing off", async () => {
    view = mount(<AssistantPage tab="expert" />)
    await flush()
    expect(view.text()).toContain("아직 프로젝트가 없어요")
    expect(view.find("배치 화면에서 이어서 요청")).toBeUndefined()
  })

  it("creates a blank project for a floor-plan image", async () => {
    view = mount(<AssistantPage tab="expert" />)
    await flush()
    await view.click("도면 이미지로 프로젝트 만들기")
    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].room).toBeUndefined()
    expect(location.hash).toBe(`#/project/${projects[0].id}`)
  })

  it("says which engines can read the request", async () => {
    view = mount(<AssistantPage tab="expert" />)
    await flush()
    const text = view.text()
    expect(text).toContain("규칙 기반")
    expect(text).toContain("이 기기 AI")
    expect(text).toContain("Ollama")
  })
})
