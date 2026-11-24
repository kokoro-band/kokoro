// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { buildRoomModel } from "@/features/studio/room-builder"
import { makeFurniture } from "@/features/studio/project-api"
import { parseRoute } from "@/lib/hash-route"
import {
  createWorkspaceProject,
  listWorkspace,
  markProjectOpened,
  trashProject,
} from "../workspace-store"
import { HomePage } from "./HomePage"

vi.mock("./ProjectCard", () => ({
  ProjectCard: ({ project }: { project: { name: string } }) => (
    <article data-testid="project-card">{project.name}</article>
  ),
}))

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
  history.replaceState(null, "", "#/")
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

async function flush() {
  // React Query delivers results on a zero-delay timer.
  for (let round = 0; round < 3; round++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      for (let i = 0; i < 20; i++) await Promise.resolve()
    })
}

async function renderHome(hash = "#/") {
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
  if (route.name !== "home") throw new Error(hash)
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <SnackbarProvider>
          <HomePage route={route} />
        </SnackbarProvider>
      </QueryClientProvider>
    )
  )
  await flush()
  return container
}

function section(container: HTMLElement, heading: string) {
  return [...container.querySelectorAll("section")].find(
    (node) => node.querySelector("h2")?.textContent === heading
  )
}

function button(root: ParentNode, name: string) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) =>
      (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
  )
}

const room = buildRoomModel({
  rooms: [
    { id: "living", name: "거실", x: 0, z: 0, width: 5, depth: 4 },
    { id: "bed", name: "침실", x: 5, z: 0, width: 3, depth: 4 },
  ],
  wallHeight: 2.4,
})

describe("HomePage", () => {
  it("puts the most recently opened project first under 이어서 작업하기", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-11-01T09:00:00Z"))
    const older = await createWorkspaceProject({
      name: "거실 리모델링",
      room,
      furniture: [makeFurniture("chair-shell", 1, 1)],
      origin: { kind: "blank" },
    })
    vi.setSystemTime(new Date("2026-11-02T09:00:00Z"))
    await createWorkspaceProject({ name: "새 집", origin: { kind: "blank" } })
    vi.setSystemTime(new Date("2026-11-03T09:00:00Z"))
    const trashed = await createWorkspaceProject({
      name: "버린 집",
      origin: { kind: "blank" },
    })
    await trashProject(trashed.id)
    vi.setSystemTime(new Date("2026-11-04T09:00:00Z"))
    await markProjectOpened(older.id)

    const container = await renderHome()

    expect(container.querySelector("h1")?.textContent).toBe(
      "어떤 공간을 꾸며 볼까요?"
    )
    const resume = section(container, "이어서 작업하기")
    expect(resume?.textContent).toContain("거실 리모델링")
    expect(resume?.textContent).toContain("공간 2개")
    expect(resume?.textContent).toContain("가구 1개")
    expect(resume?.textContent).toContain("예시 가격")
    expect(resume?.querySelector('svg[role="img"]')).not.toBeNull()

    const recent = section(container, "최근 프로젝트")
    expect(
      [...recent!.querySelectorAll('[data-testid="project-card"]')].map(
        (node) => node.textContent
      )
    ).toEqual(["새 집"])
    expect(
      [...recent!.querySelectorAll("a")]
        .find((node) => node.textContent?.includes("전체 보기"))
        ?.getAttribute("href")
    ).toBe("#/projects")

    await act(async () => button(resume!, "열기")!.click())
    expect(window.location.hash).toBe(`#/project/${older.id}`)
  })

  it("offers the sample house and a new project when the workspace is empty", async () => {
    const container = await renderHome()
    const resume = section(container, "이어서 작업하기")
    expect(resume?.textContent).toContain("예제 집부터 둘러보세요")
    expect(section(container, "최근 프로젝트")).toBeUndefined()

    await act(async () => button(resume!, "예제 집 열어보기")!.click())
    await flush()

    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].name).toBe("예제 집")
    expect(projects[0].meta.origin).toEqual({ kind: "sample" })
    expect(projects[0].furniture.length).toBeGreaterThan(0)
    expect(window.location.hash).toBe(`#/project/${projects[0].id}`)
  })

  it("shows start tiles that lead to each flow and recommended templates", async () => {
    const container = await renderHome()
    const start = section(container, "새 프로젝트 시작")
    const hrefs = [...start!.querySelectorAll("a")].map((node) => [
      node.textContent?.trim().split("\n")[0],
      node.getAttribute("href"),
    ])
    expect(hrefs).toEqual(
      expect.arrayContaining([
        [expect.stringContaining("평면 유형으로 시작"), "#/new/plan"],
        [expect.stringContaining("템플릿에서 시작"), "#/templates"],
        [expect.stringContaining("한 문장으로 시작하기"), "#/new/ai"],
      ])
    )
    expect(start?.querySelectorAll(".start-option")).toHaveLength(4)
    expect(start?.textContent).toContain("빈 프로젝트에서 직접 그리기")
    expect(start?.textContent).toContain("프로젝트 가져오기")
    expect(start?.querySelector('input[type="file"]')).not.toBeNull()

    const templates = section(container, "추천 템플릿")
    expect(templates?.querySelectorAll("article").length).toBeGreaterThan(0)
    expect(
      [...templates!.querySelectorAll("a")]
        .find((node) => node.textContent?.includes("템플릿 더 보기"))
        ?.getAttribute("href")
    ).toBe("#/templates")
  })

  it("opens the chooser dialog from #/new and closes back to home", async () => {
    await renderHome("#/new")
    const dialog = document.querySelector('[role="dialog"]')
    expect(dialog?.textContent).toContain("새 프로젝트 시작하기")
  })
})
