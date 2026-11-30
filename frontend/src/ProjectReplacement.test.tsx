// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterAll, afterEach, describe, expect, it, vi } from "vite-plus/test"
import App from "./App"
import { sampleProject } from "./features/studio/data"
import { makeFurniture } from "./features/studio/project-api"
import { buildRoomModel } from "./features/studio/room-builder"
import type { Project } from "./features/studio/types"

vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "local"))
vi.mock("./lib/use-media-query", () => ({ useMediaQuery: () => false }))
vi.mock("./features/studio/components/SceneEditor", () => ({
  SceneEditor: () => <div>WebGL 경계</div>,
}))
const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  localStorage.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
afterAll(() => vi.unstubAllEnvs())

const storageKey = "kokoro-remodel-project-v1"
const mine: Project = {
  ...structuredClone(sampleProject),
  id: "mine",
  name: "우리 집",
  dimensions: { width: 8, depth: 8, height: 2.4 },
  room: buildRoomModel({
    rooms: [{ id: "living", name: "거실", x: 0, z: 0, width: 8, depth: 8 }],
    wallHeight: 2.4,
  }),
  furniture: [makeFurniture("chair-shell", 3, 3)],
}

async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve()
  })
}

async function setup(saved: Project) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("confirm", () => true)
  localStorage.setItem(storageKey, JSON.stringify(saved))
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
  function find(name: string) {
    return [
      ...document.querySelectorAll<HTMLElement>('button,[role="menuitem"]'),
    ].find(
      (node) =>
        !node.closest("[hidden]") &&
        (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
    )
  }
  async function click(name: string) {
    const target = find(name)
    expect(target, name).toBeDefined()
    act(() => target!.click())
    await flush()
  }
  const savedName = () =>
    (JSON.parse(localStorage.getItem(storageKey)!) as Project).name
  const dialogText = () =>
    document.querySelector('[role="dialog"]')?.textContent ?? ""
  return { click, find, savedName, dialogText }
}

describe("guest project library", () => {
  it("shows each house's actual outline and walls and labels an empty plan in the project list", async () => {
    const different = { ...sampleProject, id: "house-2", name: "우리 집 2" }
    const blank = {
      ...sampleProject,
      id: "blank",
      name: "우리 집 3",
      room: undefined,
      furniture: [],
    }
    const upstairs = {
      ...blank,
      id: "only-upstairs",
      name: "윗층만 있는 집",
      floors: [
        { id: "ground", name: "1층", height: 2.4, elevation: 0 },
        {
          id: "upper",
          name: "2층",
          height: 2.4,
          elevation: 2.4,
          room: sampleProject.room,
          furniture: [],
        },
      ],
    }
    for (const item of [different, blank, upstairs])
      localStorage.setItem("kokoro-project-v2:" + item.id, JSON.stringify(item))
    const ui = await setup(mine)
    await ui.click("우리 집 프로젝트 메뉴")
    await ui.click("내 프로젝트")
    await vi.waitFor(() => expect(ui.find("우리 집 2 열기")).toBeDefined())
    for (const item of [mine, different]) {
      const button = ui.find(item.name + " 열기")!
      const svg = button.querySelector('[aria-hidden="true"] svg')!
      expect(svg, item.name).not.toBeNull()
      expect(svg.querySelector("path")?.getAttribute("d")).toBe(
        "M " + item.room!.outline.join(" L ") + " Z"
      )
      expect(svg.querySelector(".room-outline-walls")?.getAttribute("d")).toBe(
        item
          .room!.walls.map(({ a, b }) => "M" + a.join(",") + "L" + b.join(","))
          .join(" ")
      )
      expect(button.querySelector("button, [tabindex]")).toBeNull()
    }
    const upper = ui.find("윗층만 있는 집 열기")!
    expect(upper.querySelector(".room-outline-walls")).not.toBeNull()
    expect(upper.getAttribute("aria-description")).toBeNull()
    const empty = ui.find("우리 집 3 열기")!
    expect(empty.querySelector('[aria-hidden="true"]')?.textContent).toContain(
      "빈 도면"
    )
    expect(empty.getAttribute("aria-description")).toContain("구조")
  })

  it("opens the saved original after copying and keeps deletion cancellation reversible", async () => {
    const ui = await setup(mine)
    await ui.click("우리 집 프로젝트 메뉴")
    await ui.click("사본 만들기")
    await ui.click("사본 만들기")
    const copied = JSON.parse(localStorage.getItem(storageKey)!) as Project
    expect(copied.name).toBe("우리 집 사본")
    expect(copied.id).not.toBe(mine.id)
    await ui.click("우리 집 사본 프로젝트 메뉴")
    await ui.click("내 프로젝트")
    await vi.waitFor(() => expect(ui.find("우리 집 열기")).toBeDefined())
    await ui.click("우리 집 열기")
    expect(ui.savedName()).toBe("우리 집")
    await ui.click("우리 집 프로젝트 메뉴")
    await ui.click("내 프로젝트")
    await vi.waitFor(() => expect(ui.find("우리 집 사본 삭제")).toBeDefined())
    await ui.click("우리 집 사본 삭제")
    await ui.click("취소")
    expect(ui.find("우리 집 사본 열기")).toBeDefined()
    await ui.click("우리 집 사본 삭제")
    await ui.click("삭제 확인")
    await vi.waitFor(() => expect(ui.find("우리 집 사본 열기")).toBeUndefined())
    expect(ui.savedName()).toBe("우리 집")
  })

  it("starts a new house or opens the example without overwriting the saved original", async () => {
    const ui = await setup(mine)
    await ui.click("우리 집 프로젝트 메뉴")
    await ui.click("새 프로젝트")
    expect(ui.dialogText()).toContain("이름을 정하면")
    await ui.click("취소")
    expect(ui.savedName()).toBe("우리 집")
    await ui.click("우리 집 프로젝트 메뉴")
    await ui.click("예제 집 열기")
    expect(ui.savedName()).toBe(sampleProject.name)
    await ui.click(sampleProject.name + " 프로젝트 메뉴")
    await ui.click("내 프로젝트")
    await vi.waitFor(() => expect(ui.find("우리 집 열기")).toBeDefined())
    await ui.click("우리 집 열기")
    expect(ui.savedName()).toBe("우리 집")
  })
})
