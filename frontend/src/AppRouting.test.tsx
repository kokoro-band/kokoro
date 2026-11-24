// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, afterEach, describe, expect, it, vi } from "vite-plus/test"

import App from "./App"
import { assistantDraftKey } from "./features/assistant/draft"
import { preferencesKey } from "./features/settings/preferences"
import { sampleProject } from "./features/studio/data"
import {
  readWorkspaceIndex,
  writeLocalProject,
} from "./features/studio/local-project-store"
import { buildRoomModel } from "./features/studio/room-builder"
import type { Project } from "./features/studio/types"

vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "local"))
vi.mock("./lib/use-media-query", () => ({ useMediaQuery: () => false }))
vi.mock("./features/studio/components/SceneEditor", () => ({
  SceneEditor: () => <div>WebGL 경계</div>,
}))
vi.mock("./features/home/components/HomeShell", () => ({
  HomeShell: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="home-shell">{children}</div>
  ),
}))
vi.mock("./features/home/components/HomePage", () => ({
  HomePage: () => <h1>홈</h1>,
}))
vi.mock("./features/home/components/ProjectsPage", () => ({
  ProjectsPage: () => <h1>프로젝트 목록</h1>,
}))
vi.mock("./features/render/GalleryPage", () => ({
  GalleryPage: () => <h1>렌더 갤러리</h1>,
}))
vi.mock("./features/home/components/TemplatesPage", () => ({
  TemplatesPage: () => <h1>템플릿 목록</h1>,
}))

const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  localStorage.clear()
  history.replaceState(null, "", "/")
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
afterAll(() => vi.unstubAllEnvs())

const mine: Project = {
  ...structuredClone(sampleProject),
  id: "mine",
  name: "우리 집",
  room: buildRoomModel({
    rooms: [{ id: "living", name: "거실", x: 0, z: 0, width: 8, depth: 8 }],
    wallHeight: 2.4,
  }),
  dimensions: { width: 8, depth: 8, height: 2.4 },
  furniture: [],
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve()
  })
}

async function render(hash: string) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  history.replaceState(null, "", `/${hash}`)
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
        <App />
      </QueryClientProvider>
    )
  )
  await flush()
  return container
}

async function go(hash: string) {
  act(() => {
    window.location.hash = hash
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  })
  await flush()
}

function button(name: string) {
  return [
    ...document.querySelectorAll<HTMLElement>('button,a,[role="menuitem"]'),
  ].find(
    (node) =>
      (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
  )
}

describe("app routes", () => {
  it("opens the home page when no route is given", async () => {
    const view = await render("")
    expect(view.querySelector("h1")?.textContent).toBe("홈")
  })

  it.each([
    ["#/projects", "프로젝트 목록"],
    ["#/projects/trash", "프로젝트 목록"],
    ["#/templates", "템플릿 목록"],
    ["#/gallery", "렌더 갤러리"],
    ["#/assistant", "추천 도우미"],
    ["#/assistant/expert", "추천 도우미"],
  ])("shows %s inside the home shell", async (hash, heading) => {
    const view = await render(hash)
    expect(
      view.querySelector('[data-testid="home-shell"] h1')?.textContent
    ).toBe(heading)
  })

  it("opens the project named in the route in the editor", async () => {
    writeLocalProject(mine)
    writeLocalProject({ ...structuredClone(sampleProject), id: "other" })
    await render("#/project/mine")
    expect(button("우리 집 프로젝트 메뉴")).toBeDefined()
    expect(button("코코로 홈")?.getAttribute("href")).toBe("#/")
  })

  it("explains a missing project and links back to the list", async () => {
    const view = await render("#/project/gone")
    expect(view.textContent).toContain("프로젝트를 찾을 수 없어요")
    expect(button("모든 프로젝트 보기")?.getAttribute("href")).toBe(
      "#/projects"
    )
  })

  it("opens the example as a separate project without replacing mine", async () => {
    writeLocalProject(mine)
    await render("#/project/mine")
    act(() => button("우리 집 프로젝트 메뉴")!.click())
    await flush()
    act(() => button("예제 집 열기")!.click())
    await flush()

    const ids = readWorkspaceIndex().projects.map((meta) => meta.id)
    expect(ids).toHaveLength(2)
    expect(ids).toContain("mine")
    const example = ids.find((id) => id !== "mine")!
    expect(window.location.hash).toBe(`#/project/${example}`)
    expect(button(`${sampleProject.name} 프로젝트 메뉴`)).toBeDefined()
  })

  it("sends 새 프로젝트 from the editor to the home chooser", async () => {
    writeLocalProject(mine)
    await render("#/project/mine")
    act(() => button("우리 집 프로젝트 메뉴")!.click())
    await flush()
    act(() => button("새 프로젝트")!.click())
    await flush()
    expect(window.location.hash).toBe("#/new")
  })

  it("records when a project was opened", async () => {
    writeLocalProject(mine)
    await render("#/project/mine")
    expect(
      readWorkspaceIndex().projects.find((meta) => meta.id === "mine")?.openedAt
    ).not.toBeNull()
  })

  it("remounts the editor when the route switches projects", async () => {
    writeLocalProject(mine)
    writeLocalProject({
      ...structuredClone(mine),
      id: "second",
      name: "둘째 집",
    })
    await render("#/project/mine")
    await go("#/project/second")
    expect(button("둘째 집 프로젝트 메뉴")).toBeDefined()
    expect(button("우리 집 프로젝트 메뉴")).toBeUndefined()
  })

  it("opens a structured project in the start view chosen in settings", async () => {
    localStorage.setItem(
      preferencesKey,
      JSON.stringify({ startView: "structure" })
    )
    writeLocalProject(mine)
    await render("#/project/mine")
    expect(button("구조")?.getAttribute("aria-current")).toBe("page")
  })

  it("fills the assistant input once with a draft from 추천 도우미", async () => {
    writeLocalProject(mine)
    sessionStorage.setItem(
      assistantDraftKey,
      JSON.stringify({ projectId: "mine", text: "소파를 창가로 옮겨줘" })
    )
    await render("#/project/mine")
    const inputs = [...document.querySelectorAll("textarea")].map(
      (node) => node.value
    )
    expect(inputs).toContain("소파를 창가로 옮겨줘")
    expect(sessionStorage.getItem(assistantDraftKey)).toBeNull()
  })

  it("opens a structured project in 배치 by default", async () => {
    writeLocalProject(mine)
    await render("#/project/mine")
    expect(button("배치")?.getAttribute("aria-current")).toBe("page")
  })
})
