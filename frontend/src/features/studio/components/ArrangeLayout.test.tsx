// @vitest-environment happy-dom
import { act, createRef, useImperativeHandle, useState } from "react"
import type { ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { ArrangeView } from "./ArrangeView"
import { useStudioController } from "../hooks/useStudioController"
import { sampleProject } from "../data"
import { buildRoomModel } from "../room-builder"
import type { Furniture, Project } from "../types"

vi.mock("./SceneEditor", () => ({
  SceneEditor: (props: {
    leadingControls?: ReactNode
    trailingControls?: ReactNode
    status?: ReactNode
  }) => (
    <section aria-label="배치 화면">
      {props.leadingControls}
      {props.status}
      {props.trailingControls}
    </section>
  ),
}))

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

const chair = (id: string, x: number, z: number): Furniture => ({
  id,
  catalogId: "chair-shell",
  name: id === "a" ? "셸 체어 A" : "셸 체어 B",
  category: "의자",
  x,
  z,
  rotation: 0,
  color: "#000000",
})

async function setup(furniture: Furniture[] = []) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const project: Project = {
    ...sampleProject,
    dimensions: { width: 8, depth: 8, height: 2.4 },
    room: buildRoomModel({
      rooms: [{ id: "room", name: "거실", x: 0, z: 0, width: 8, depth: 8 }],
      wallHeight: 2.4,
    }),
    furniture,
  }
  localStorage.setItem("kokoro-remodel-project-v1", JSON.stringify(project))
  const client = new QueryClient()
  const controller = createRef<ReturnType<typeof useStudioController>>()
  function Harness() {
    const studio = useStudioController()
    useImperativeHandle(controller, () => studio)
    const [roomIndex, setRoomIndex] = useState<number | null>(0)
    return (
      <ArrangeView
        studio={studio}
        roomIndex={roomIndex}
        isMobile={false}
        onRoomChange={setRoomIndex}
        onOpenStructure={() => {}}
      />
    )
  }
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(async () => {
    await act(async () => root.unmount())
    client.clear()
    container.remove()
  })
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <SnackbarProvider>
          <Harness />
        </SnackbarProvider>
      </QueryClientProvider>
    )
  )
  const button = (name: string | RegExp, scope: ParentNode = container) =>
    [...scope.querySelectorAll<HTMLButtonElement>("button")].find((node) => {
      const label = node.getAttribute("aria-label") ?? node.textContent ?? ""
      return typeof name === "string" ? label.trim() === name : name.test(label)
    })
  const click = async (name: string | RegExp, scope?: ParentNode) => {
    const target = button(name, scope)
    expect(target, String(name)).toBeDefined()
    await act(async () => target!.click())
  }
  const panel = () =>
    container.querySelector<HTMLElement>('aside[aria-label="편집 도구"]')
  const issueList = () =>
    container.querySelector<HTMLElement>(
      '[aria-label="배치 확인이 필요한 가구"]'
    )
  return { container, controller, button, click, panel, issueList }
}

describe("editing panel floats over the view only when needed", () => {
  it("leaves the view wide until furniture is picked or AI is opened", async () => {
    const ui = await setup()
    expect(ui.panel()).toBeNull()
    const ai = ui.button("AI 배치")!
    expect(ai.getAttribute("aria-pressed")).toBe("false")
    await ui.click("AI 배치")
    expect(ui.panel()?.querySelector("textarea")).not.toBeNull()
    expect(ai.getAttribute("aria-pressed")).toBe("true")
    await ui.click("AI 배치")
    expect(ui.panel()).toBeNull()
  })

  it("shows AI over the picked furniture and returns to it when AI closes", async () => {
    const ui = await setup([chair("a", 2, 2)])
    await act(async () => ui.controller.current!.selectFurniture("a"))
    await ui.click("AI 배치")
    expect(ui.panel()?.querySelector("textarea")).not.toBeNull()
    expect(ui.panel()?.textContent).not.toContain("셸 체어 A")
    await ui.click("AI 배치 닫기", ui.panel()!)
    expect(ui.panel()?.textContent).toContain("셸 체어 A")
    expect(ui.button("AI 배치")!.getAttribute("aria-pressed")).toBe("false")
  })

  it("shows the picked furniture and hides again when the panel is closed", async () => {
    const ui = await setup([chair("a", 2, 2)])
    await act(async () => ui.controller.current!.selectFurniture("a"))
    expect(ui.panel()?.textContent).toContain("셸 체어 A")
    expect(ui.panel()?.querySelector('[role="tab"]')).toBeNull()
    await ui.click("선택 해제", ui.panel()!)
    expect(ui.panel()).toBeNull()
    expect(ui.controller.current!.selectedId).toBeNull()
    expect(ui.controller.current!.project.furniture).toHaveLength(1)
  })
})

describe("placement status floats on the view", () => {
  it("shows a count that opens the list and jumps to the picked item", async () => {
    const ui = await setup([chair("a", 2, 2), chair("b", 2, 2)])
    expect(ui.issueList()).toBeNull()
    const pill = ui.button("배치 확인 필요 2개")!
    expect(pill.getAttribute("aria-expanded")).toBe("false")
    await ui.click("배치 확인 필요 2개")
    expect(pill.getAttribute("aria-expanded")).toBe("true")
    const list = ui.issueList()!
    expect(list.textContent).toContain("다른 가구와 겹쳐 있어요")
    await ui.click(/셸 체어 B/, list)
    expect(ui.controller.current!.selectedId).toBe("b")
    expect(ui.issueList()).toBeNull()
    expect(ui.panel()?.querySelector(".placement-issue-detail")).not.toBeNull()
  })

  it("closes the list with Escape and shows nothing without issues", async () => {
    const ui = await setup([chair("a", 2, 2), chair("b", 2, 2)])
    await ui.click("배치 확인 필요 2개")
    await act(async () =>
      ui
        .issueList()!
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        )
    )
    expect(ui.issueList()).toBeNull()
    const clean = await setup([chair("a", 2, 2)])
    expect(clean.button(/배치 확인/)).toBeUndefined()
  })
})

describe("room and furniture panel collapses", () => {
  it("folds the left panel away and brings it back", async () => {
    const ui = await setup()
    const navigator = () =>
      ui.container.querySelector<HTMLElement>(".arrange-navigator")
    expect(navigator()?.hidden).toBe(false)
    await ui.click("방과 가구 패널 접기")
    expect(navigator()?.hidden).toBe(true)
    const toggle = ui.button("방과 가구 패널 펼치기")!
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    await ui.click("방과 가구 패널 펼치기")
    expect(navigator()?.hidden).toBe(false)
  })
})

describe("room and furniture panel remembers its state", () => {
  it("toggles with the backslash key and stays folded after reopening", async () => {
    await setup()
    const navigator = () =>
      document.querySelector<HTMLElement>(".arrange-navigator")
    await act(async () =>
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "\\",
          code: "Backslash",
          bubbles: true,
        })
      )
    )
    expect(navigator()?.hidden).toBe(true)
    for (const cleanup of cleanups.splice(0)) await cleanup()
    await setup()
    expect(navigator()?.hidden).toBe(true)
    expect(
      document.querySelector('[aria-label="방과 가구 패널 펼치기"]')
    ).not.toBeNull()
  })
})
