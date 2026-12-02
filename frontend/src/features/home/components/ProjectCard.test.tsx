// @vitest-environment happy-dom
import { useState } from "react"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test"

import { buildRoomModel } from "@/features/studio/room-builder"
import { makeFurniture } from "@/features/studio/project-api"

import { createWorkspaceProject, trashProject } from "../workspace-store"
import { useWorkspace } from "../workspace-queries"
import { ProjectCard } from "./ProjectCard"
import { flush, mount, stubStorage } from "./projects-test-harness"

vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "local"))
afterAll(() => vi.unstubAllEnvs())

const cleanups: (() => void)[] = []
beforeEach(() => {
  stubStorage()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 10, 15, 10))
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  document.body.innerHTML = ""
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const room = buildRoomModel({
  rooms: [
    { id: "living", name: "거실", x: 0, z: 0, width: 5, depth: 4 },
    { id: "bed", name: "침실", x: 5, z: 0, width: 3, depth: 4 },
  ],
  wallHeight: 2.4,
})

function Harness({
  view,
  selectable,
}: {
  view: "grid" | "list"
  selectable?: boolean
}) {
  const workspace = useWorkspace()
  const [selected, setSelected] = useState(false)
  const project = workspace.data?.projects[0]
  if (!project) return null
  return (
    <ProjectCard
      project={project}
      view={view}
      selectable={selectable}
      selected={selected}
      onSelectedChange={setSelected}
    />
  )
}

async function seed(
  origin: Parameters<typeof createWorkspaceProject>[0]["origin"]
) {
  const project = await createWorkspaceProject({
    name: "햇살 거실",
    room,
    furniture: [makeFurniture("chair-shell", 1, 1)],
    origin,
  })
  vi.setSystemTime(new Date(2026, 10, 18, 10))
  return project
}

async function setup(view: "grid" | "list", selectable?: boolean) {
  const ui = mount(<Harness view={view} selectable={selectable} />)
  cleanups.push(ui.unmount)
  await flush()
  return ui
}

describe("ProjectCard", () => {
  it("shows plan, stats, edit time and origin, and links to the editor", async () => {
    const project = await seed({
      kind: "template",
      templateId: "sunny",
      label: "햇살 드는 미니멀 거실",
    })
    const ui = await setup("grid")
    const card = ui.card("햇살 거실")!
    expect(card.querySelector('svg[role="img"]')).not.toBeNull()
    const { areaPyeong } = project.stats
    expect(card.textContent).toContain(
      `${areaPyeong!.toFixed(1)}평 · 공간 2개 · 가구 1개`
    )
    expect(card.textContent).toContain("수정 3일 전")
    expect(card.textContent).toContain("템플릿 · 햇살 드는 미니멀 거실")
    const link = card.querySelector("a[href]")
    expect(link?.getAttribute("href")).toBe(`#/project/${project.id}`)
    expect(link?.querySelector("button")).toBeNull()
    expect(ui.find("햇살 거실 메뉴", card)).toBeDefined()
  })

  it("hides the origin label for blank projects", async () => {
    await seed({ kind: "blank" })
    const ui = await setup("grid")
    expect(ui.card("햇살 거실")?.querySelector(".project-origin")).toBeNull()
  })

  it("toggles the bookmark with aria-pressed", async () => {
    await seed({ kind: "blank" })
    const ui = await setup("grid")
    await ui.click("즐겨찾기에 추가")
    const star = ui.find("즐겨찾기에서 빼기")
    expect(star?.getAttribute("aria-pressed")).toBe("true")
    await ui.click("즐겨찾기에서 빼기")
    expect(ui.find("즐겨찾기에 추가")?.getAttribute("aria-pressed")).toBe(
      "false"
    )
  })

  it("lists the menu actions in Korean", async () => {
    await seed({ kind: "blank" })
    const ui = await setup("grid")
    await ui.click("햇살 거실 메뉴")
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(
      (node) => node.textContent?.trim()
    )
    expect(items).toEqual([
      "열기",
      "이름 바꾸기",
      "복제",
      "폴더로 이동",
      "즐겨찾기에 추가",
      "JSON 내보내기",
      "휴지통으로 이동",
    ])
  })

  it("renders a labelled row with every column in list view", async () => {
    const project = await seed({ kind: "sample" })
    const ui = await setup("list")
    const row = ui.card("햇살 거실")!
    expect(row.closest('[data-view="list"]')).not.toBeNull()
    expect(row.textContent).toContain(
      `${project.stats.areaPyeong!.toFixed(1)}평`
    )
    expect(row.textContent).toContain("공간 2개")
    expect(row.textContent).toContain("가구 1개")
    expect(row.textContent).toContain("예시 비용")
    expect(row.textContent).toContain("2026년 11월 15일")
    expect(row.textContent).toContain("예제")
  })

  it("offers a labelled selection checkbox when selectable", async () => {
    await seed({ kind: "blank" })
    const ui = await setup("grid", true)
    const box = ui.find("햇살 거실 선택") as HTMLInputElement
    expect(box?.type).toBe("checkbox")
    await ui.click("햇살 거실 선택")
    expect((ui.find("햇살 거실 선택") as HTMLInputElement).checked).toBe(true)
  })

  it("shows the trash variant without an open link", async () => {
    const project = await seed({ kind: "blank" })
    await trashProject(project.id)
    const ui = await setup("grid")
    const card = ui.card("햇살 거실")!
    expect(card.querySelector("a[href]")).toBeNull()
    expect(card.textContent).toContain("휴지통으로 옮긴 날")
    expect(card.textContent).toContain("2026년 11월 18일")
    await ui.click("햇살 거실 메뉴")
    const items = [...document.querySelectorAll('[role="menuitem"]')].map(
      (node) => node.textContent?.trim()
    )
    expect(items).toEqual(["복구", "영구 삭제"])
    await ui.click("복구")
    expect(ui.card("햇살 거실")?.querySelector("a[href]")).not.toBeNull()
  })
})
