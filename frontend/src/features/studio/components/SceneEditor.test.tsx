// @vitest-environment happy-dom
import { act, useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { SceneEditor } from "./SceneEditor"
import { NewProjectDialog } from "./NewProjectDialog"
import { useShortcut } from "../hooks/useShortcut"
import { sampleProject } from "../data"
import type { Furniture, ViewMode } from "../types"
import type { CursorTool } from "../scene-interaction"

// Keep actual SceneEditor, SEED menu/dialog and hotkeys. Replace only WebGL.
vi.mock("../RoomScene", () => ({
  RoomScene: function MockRoomScene({
    mode,
    onVrGuideMode,
    tool,
    cameraMode,
    showOverviewRoomNames,
    showInteriorRoomNames,
    doorStates,
    highlightedDoorId,
    furniture,
  }: {
    mode: ViewMode
    onVrGuideMode: (mode: "headset") => void
    tool: CursorTool
    cameraMode?: string
    showOverviewRoomNames?: boolean
    showInteriorRoomNames?: boolean
    doorStates: Record<string, boolean>
    highlightedDoorId: string | null
    furniture: Furniture[]
  }) {
    useEffect(() => {
      if (mode === "vr") onVrGuideMode("headset")
    }, [mode, onVrGuideMode])
    return (
      <output
        aria-label="장면 입력"
        data-tool={tool}
        data-camera={cameraMode}
        data-overview-names={showOverviewRoomNames}
        data-room-names={showInteriorRoomNames}
        data-furniture={JSON.stringify(furniture.map((item) => item.id))}
        data-doors={JSON.stringify(doorStates)}
        data-highlight={highlightedDoorId ?? ""}
      />
    )
  },
}))
const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
})
async function flush() {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}
async function key(
  target: HTMLElement,
  key: string,
  code: string,
  extra: KeyboardEventInit = {}
) {
  act(() => {
    for (const type of ["keydown", "keyup"])
      target.dispatchEvent(
        new KeyboardEvent(type, {
          bubbles: true,
          cancelable: true,
          key,
          code,
          ...extra,
        })
      )
  })
  await flush()
}
async function setup(initialRoom: number | null = null, selected = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const project = structuredClone(sampleProject)
  const doors = project
    .room!.openings.filter((opening) => opening.type === "door")
    .slice(0, 2)
  project.room!.openings = doors
  const actions = { rotate: vi.fn(), duplicate: vi.fn(), flip: vi.fn() }
  const undo = vi.fn()
  const redo = vi.fn()
  function Harness() {
    const [mode, setMode] = useState<ViewMode>("3d")
    const [roomIndex, setRoomIndex] = useState(initialRoom)
    const [dialog, setDialog] = useState(false)
    const [view, setView] = useState("arrange")
    useShortcut("viewStructure", () => setView("structure"))
    useShortcut("viewArrange", () => setView("arrange"))
    return (
      <SnackbarProvider>
        <button onClick={() => setDialog(true)}>새 프로젝트 열기</button>
        <input aria-label="치수" />
        <textarea aria-label="배치 요청" />
        <div contentEditable aria-label="편집 영역" />
        <output aria-label="화면">{view}</output>
        <SceneEditor
          project={project}
          minimap={<div aria-label="집 미니맵">축소 도면</div>}
          focusRoom={roomIndex === null ? null : project.room!.rooms[roomIndex]}
          onShowHouse={() => setRoomIndex(null)}
          selectedId={selected ? project.furniture[0].id : null}
          selectionActions={actions}
          mode={mode}
          canUndo
          canRedo
          onModeChange={setMode}
          onUndo={undo}
          onRedo={redo}
          onFullscreenError={() => {}}
          onSelect={() => {}}
          onMove={() => true}
          onMoveEnd={() => {}}
          onConstrainPose={(item) => item}
          onPlace={() => true}
        />
        <NewProjectDialog
          open={dialog}
          onOpenChange={setDialog}
          busy={false}
          onSubmit={async () => true}
        />
      </SnackbarProvider>
    )
  }
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    container.remove()
  })
  act(() => root.render(<Harness />))
  await act(async () => vi.dynamicImportSettled())
  await flush()
  const scene = () =>
    container.querySelector<HTMLOutputElement>('[aria-label="장면 입력"]')!
  const button = (name: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (node) =>
        (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
    )!
  async function click(name: string) {
    act(() => button(name).click())
    await flush()
  }
  const states = (): Record<string, boolean> =>
    JSON.parse(scene().dataset.doors!)
  const tool = () => scene().dataset.tool
  const menu = () => document.querySelector<HTMLElement>('[role="menu"]')
  const items = () => [
    ...(menu()?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
  ]
  return {
    container,
    actions,
    scene,
    button,
    click,
    states,
    tool,
    menu,
    items,
    doors,
    undo,
    redo,
  }
}

function roomNamesChoice(container: HTMLElement) {
  return (
    [...container.querySelectorAll("label")]
      .find((label) => label.textContent?.trim() === "방 이름 표시")
      ?.querySelector("input") ?? undefined
  )
}
async function enableWalking(container: HTMLElement) {
  const select = container.querySelector<HTMLSelectElement>(
    'select[aria-label="3D 카메라 시점"]'
  )!
  await act(async () => {
    select.value = "walk"
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

describe("scene tools wired to actual keyboard controls", () => {
  it("switches from orbit to walking and top view only in 3D and restores furniture tools", async () => {
    const app = await setup(null, true)
    const picker = () =>
      app.container.querySelector<HTMLSelectElement>(
        'select[aria-label="3D 카메라 시점"]'
      )
    expect(picker()?.value).toBe("orbit")
    const change = async (mode: string) => {
      await act(async () => {
        picker()!.value = mode
        picker()!.dispatchEvent(new Event("change", { bubbles: true }))
      })
    }
    const selection = () =>
      app.container.querySelector('[aria-label="선택 가구 도구"]')
    expect(selection()).not.toBeNull()
    await change("walk")
    expect(selection()).toBeNull()
    expect(app.scene()?.dataset.camera).toBe("walk")
    expect(app.button("앞으로 걷기")).toBeDefined()
    expect(
      app.container.querySelector('[aria-label="걷기 영역"]')
    ).not.toBeNull()
    await change("top")
    expect(selection()).not.toBeNull()
    expect(app.scene()?.dataset.camera).toBe("top")
    expect(app.button("앞으로 걷기")).toBeUndefined()
    await app.click("2D")
    expect(picker()).toBeNull()
    await app.click("VR")
    expect(picker()).toBeNull()
    await app.click("3D")
    expect(picker()?.value).toBe("orbit")
  })
  it("remembers the overview room names independently of 2D and interior names", async () => {
    const overview = (container: HTMLElement) =>
      container.querySelector<HTMLInputElement>(
        'input[aria-label="전체 집 방 이름 표시"]'
      )
    const first = await setup()
    expect(overview(first.container)?.checked).toBe(true)
    act(() => overview(first.container)!.click())
    expect(first.scene().dataset.overviewNames).toBe("false")
    await enableWalking(first.container)
    expect(overview(first.container)).toBeNull()
    expect(roomNamesChoice(first.container)?.checked).toBe(false)
    act(() => roomNamesChoice(first.container)!.click())
    await first.click("2D")
    expect(overview(first.container)).toBeNull()
    await first.click("VR")
    expect(overview(first.container)).toBeNull()
    expect(roomNamesChoice(first.container)?.checked).toBe(true)
    const next = await setup()
    expect(overview(next.container)?.checked).toBe(false)
    expect(next.scene().dataset.roomNames).toBe("true")
    act(() => overview(next.container)!.click())
    expect(next.scene().dataset.overviewNames).toBe("true")
    const focused = await setup(0)
    expect(overview(focused.container)).toBeNull()
    await focused.click("집 전체")
    expect(overview(focused.container)?.checked).toBe(true)
  })
  it("shares the interior room-name choice between walking and VR and remembers it on the next visit", async () => {
    const app = await setup()
    expect(roomNamesChoice(app.container)).toBeUndefined()
    await enableWalking(app.container)
    expect(roomNamesChoice(app.container)?.checked).toBe(false)
    expect(app.scene().dataset.roomNames).toBe("false")
    act(() => roomNamesChoice(app.container)!.click())
    expect(app.scene().dataset.roomNames).toBe("true")
    await app.click("2D")
    expect(roomNamesChoice(app.container)).toBeUndefined()
    expect(app.button("벽 치수")?.getAttribute("aria-pressed")).toBe("true")
    await app.click("VR")
    expect(roomNamesChoice(app.container)?.checked).toBe(true)
    const next = await setup()
    await next.click("VR")
    expect(roomNamesChoice(next.container)?.checked).toBe(true)
    act(() => roomNamesChoice(next.container)!.click())
    await next.click("3D")
    await enableWalking(next.container)
    expect(roomNamesChoice(next.container)?.checked).toBe(false)
    expect(next.scene().dataset.roomNames).toBe("false")
  })
  it("can switch room names for the visit when browser storage is unavailable", async () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("blocked")
      },
      setItem() {
        throw new Error("blocked")
      },
    })
    const app = await setup()
    await app.click("VR")
    expect(roomNamesChoice(app.container)?.checked).toBe(false)
    act(() => roomNamesChoice(app.container)!.click())
    await app.click("3D")
    await enableWalking(app.container)
    expect(roomNamesChoice(app.container)?.checked).toBe(true)
    expect(app.scene().dataset.roomNames).toBe("true")
  })
  it("restores both choices for wall dimensions when entering the editor again", async () => {
    const first = await setup()
    await first.click("2D")
    expect(first.button("벽 치수")?.getAttribute("aria-pressed")).toBe("true")
    await first.click("벽 치수")

    const second = await setup()
    await second.click("2D")
    expect(second.button("벽 치수")?.getAttribute("aria-pressed")).toBe("false")
    await second.click("벽 치수")

    const third = await setup()
    await third.click("2D")
    expect(third.button("벽 치수")?.getAttribute("aria-pressed")).toBe("true")
  })
  it("can hide wall dimensions when the browser denies access to storage", async () => {
    vi.stubGlobal("localStorage", {
      getItem() {
        throw new Error("blocked")
      },
      setItem() {
        throw new Error("blocked")
      },
    })
    const app = await setup()
    await app.click("2D")
    expect(app.button("벽 치수")?.getAttribute("aria-pressed")).toBe("true")
    await app.click("벽 치수")
    expect(app.button("벽 치수")?.getAttribute("aria-pressed")).toBe("false")
  })
  it("shows camera controls during editing and remembers the plan dimension switch across view changes", async () => {
    const app = await setup()
    expect(app.button("확대")).toBeDefined()
    expect(app.button("축소")).toBeDefined()
    expect(app.button("화면에 맞추기")).toBeDefined()
    await app.click("2D")
    expect(app.button("벽 치수")?.getAttribute("aria-pressed")).toBe("true")
    await app.click("벽 치수")
    await app.click("3D")
    expect(app.button("벽 치수")).toBeUndefined()
    await app.click("2D")
    expect(app.button("벽 치수")?.getAttribute("aria-pressed")).toBe("false")
    await app.click("VR")
    expect(app.button("확대")).toBeUndefined()
    expect(app.button("3D")?.closest(".viewport-toolbar")).toBeTruthy()
  })
  it("provides rotate and duplicate next to selected furniture and hides the tools in VR", async () => {
    const app = await setup(null, true)
    expect(
      app.container.querySelector('[aria-label="선택 가구 도구"]')
    ).not.toBeNull()
    await app.click("선택 가구 90도 회전")
    await app.click("선택 가구 복사")
    expect(app.actions.rotate).toHaveBeenCalledOnce()
    expect(app.actions.duplicate).toHaveBeenCalledOnce()
    await app.click("VR")
    expect(
      app.container.querySelector('[aria-label="선택 가구 도구"]')
    ).toBeNull()
  })

  it("describes each cursor tool without exposing its closed help as a dialog", async () => {
    const app = await setup()
    for (const [name, instruction] of [
      ["선택", "가구를 눌러 선택해요"],
      ["가구 이동", "가구를 다른 방까지 끌어"],
      ["화면 이동", "오른쪽 버튼을 누르고 끌면 회전해요"],
    ]) {
      const button = app.button(name)
      const hint = document.getElementById(
        button.getAttribute("aria-describedby") ?? ""
      )
      expect(hint?.textContent).toContain(instruction)
      expect(hint?.getAttribute("role")).toBe("tooltip")
      expect(hint?.getAttribute("aria-hidden")).toBe("true")
      expect(hint?.closest('[role="dialog"]')).toBeNull()
    }
  })

  it("describes how to drag to an offscreen room in the 2D plan", async () => {
    const app = await setup(0)
    await app.click("2D")
    const help = app.button("가구 이동").getAttribute("aria-describedby")!
    expect(document.getElementById(help)?.textContent).toContain(
      "도면 가장자리"
    )
  })

  it("shows the tool keys at rest and remembers dismissal of the first pan tip", async () => {
    localStorage.removeItem("kokoro-pan-tip-v1")
    try {
      const app = await setup()
      const choices = app.container.querySelector('[aria-label="커서 도구"]')!
      expect(
        [...choices.querySelectorAll("button kbd")].map(
          (key) => key.textContent
        )
      ).toEqual(["1", "2", "3"])
      expect(
        [...choices.querySelectorAll('[role="radio"]')].map((button) =>
          button.getAttribute("aria-keyshortcuts")
        )
      ).toEqual(["1", "2", "3"])
      const tip = () =>
        app.container.querySelector('[aria-label="화면 이동 안내"]')
      expect(tip()?.textContent).toContain("Shift")
      expect(tip()?.textContent).toContain("⌘")
      const dismiss = tip()?.querySelector("button")
      expect(dismiss).toBeDefined()
      await act(async () => dismiss!.click())
      expect(tip()).toBeNull()
      const next = await setup()
      expect(
        next.container.querySelector('[aria-label="화면 이동 안내"]')
      ).toBeNull()
    } finally {
      localStorage.removeItem("kokoro-pan-tip-v1")
    }
  })

  it("shows the focused room next to the view modes and returns to the whole house", async () => {
    const app = await setup(0)
    const scope = app.container.querySelector('[aria-label="공간 보기"]')
    expect(scope?.querySelector('[aria-current="location"]')?.textContent).toBe(
      sampleProject.room!.rooms[0].name
    )
    await app.click("집 전체")
    expect(scope?.querySelector('[aria-current="location"]')?.textContent).toBe(
      "집 전체"
    )
    expect(app.button("3D").getAttribute("aria-checked")).toBe("true")
  })
  it("shows furniture in every walkable room in VR and restores the editing scope on return", async () => {
    const app = await setup(0)
    const visible = (): string[] => JSON.parse(app.scene().dataset.furniture!)
    const focused = visible()
    const all = sampleProject.furniture.map((item) => item.id)
    expect(focused.length).toBeLessThan(all.length)
    await app.click("VR")
    expect(visible()).toEqual(all)
    await app.click("3D")
    expect(visible()).toEqual(focused)
  })
  it("keeps the minimap for a focused room without duplicating the whole-house plan", async () => {
    const house = await setup()
    await house.click("2D")
    expect(house.container.querySelector('[aria-label="집 미니맵"]')).toBeNull()
    const room = await setup(0)
    await room.click("2D")
    expect(
      room.container.querySelector('[aria-label="집 미니맵"]')
    ).not.toBeNull()
  })
  it("shows the VR starting room, explains controller actions and returns directly to the same room in 3D", async () => {
    const app = await setup(0)
    await app.click("VR")
    const panel = app.container.querySelector(".vr-entry-card")!
    expect(panel.textContent).toContain(sampleProject.room!.rooms[0].name)
    expect(
      panel.querySelector(".vr-controller-guide summary")?.textContent
    ).toBe("컨트롤러 조작법")
    expect(
      panel.querySelector<HTMLDetailsElement>(".vr-controller-guide")?.open
    ).toBe(true)
    expect(panel.textContent).toContain("그립")
    expect(panel.textContent).toContain("왼쪽 스틱")
    expect(panel.textContent).toContain("오른쪽 스틱")
    expect(panel.textContent).toContain("트리거")
    await app.click("3D로 돌아가기")
    expect(document.activeElement).toBe(
      app.container.querySelector('[aria-label="공간 보기"]')
    )
    expect(app.button("3D").getAttribute("aria-checked")).toBe("true")
    expect(
      app.container.querySelector('[aria-current="location"]')?.textContent
    ).toBe(sampleProject.room!.rooms[0].name)
  })
  it("puts the editing area in the tab order and describes how to move furniture", async () => {
    const app = await setup()
    const area = app.container.querySelector<HTMLElement>(
      '[aria-label="가구 편집 영역"]'
    )!
    expect(area.tabIndex).toBe(0)
    expect(area.contains(app.scene())).toBe(true)
    const help = document.getElementById(
      area.getAttribute("aria-describedby")!
    )!.textContent
    expect(help).toContain("방향키")
    expect(help).toContain("0.1 m")
    expect(help).toContain("Shift")
    expect(help).toContain("0.5 m")
    await app.click("VR")
    // A headset has no arrow keys, so the VR entry screen does not offer them.
    expect(
      app.container.querySelector('[aria-label="가구 편집 영역"]')
    ).toBeNull()
  })
  it("selects each digit tool in both 2D and 3D and passes it to the scene", async () => {
    const app = await setup()
    for (const mode of ["2D", "3D"]) {
      await app.click(mode)
      app.button(mode).focus()
      for (const [digit, tool] of [
        ["1", "select"],
        ["3", "pan"],
        ["2", "move"],
      ]) {
        await key(app.button(mode), digit, `Digit${digit}`)
        expect(app.tool()).toBe(tool)
        expect(
          app.container
            .querySelector(`[aria-label="커서 도구"] [data-value="${tool}"]`)
            ?.getAttribute("aria-checked")
        ).toBe("true")
      }
    }
  })
  it("keeps toolbar clicks and arrow navigation in sync with the scene", async () => {
    const app = await setup()
    await app.click("선택")
    expect(app.tool()).toBe("select")
    app.button("선택").focus()
    await key(app.button("선택"), "ArrowRight", "ArrowRight")
    expect(app.tool()).toBe("move")
    expect(document.activeElement === app.button("가구 이동")).toBe(true)
    await app.click("화면 이동")
    expect(app.tool()).toBe("pan")
  })
  it("protects editable fields, composition and key repeat", async () => {
    const app = await setup()
    for (const input of app.container.querySelectorAll<HTMLElement>(
      "input,textarea,[contenteditable]"
    )) {
      input.focus()
      await key(input, "1", "Digit1")
      await key(input, "3", "Digit3")
      await key(input, "1", "Digit1", { altKey: true })
    }
    const trigger = app.button("3D")
    trigger.focus()
    await key(trigger, "1", "Digit1", { isComposing: true })
    await key(trigger, "3", "Digit3", { repeat: true })
    expect(app.tool()).toBe("move")
    expect(
      app.container.querySelector('[aria-label="화면"]')?.textContent
    ).toBe("arrange")
  })
  it("routes Alt+digit to the screen hook rather than the tool", async () => {
    const app = await setup()
    const trigger = app.button("3D")
    trigger.focus()
    await key(trigger, "¡", "Digit1", { altKey: true })
    expect(
      app.container.querySelector('[aria-label="화면"]')?.textContent
    ).toBe("structure")
    expect(app.tool()).toBe("move")
  })
  it("does not change desktop tools in VR and restores the prior tool on return", async () => {
    const app = await setup()
    await app.click("선택")
    await app.click("VR")
    app.button("VR").focus()
    for (const digit of ["2", "3"])
      await key(app.button("VR"), digit, `Digit${digit}`)
    expect(app.container.querySelector('[aria-label="커서 도구"]')).toBeNull()
    expect(app.tool()).toBe("select")
    await app.click("3D")
    expect(app.tool()).toBe("select")
  })
  it("blocks background tool keys while a real SEED dialog is open, then restores them", async () => {
    const app = await setup()
    await app.click("새 프로젝트 열기")
    expect(document.querySelector('[aria-modal="true"]')).not.toBeNull()
    await key(document.body, "1", "Digit1")
    expect(app.tool()).toBe("move")
    const cancel = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((item) => item.textContent?.trim() === "취소")!
    act(() => cancel.click())
    await flush()
    app.button("3D").focus()
    await key(app.button("3D"), "1", "Digit1")
    expect(app.tool()).toBe("select")
  })
  it("opens the real door menu with the keyboard and returns focus on Escape", async () => {
    const app = await setup()
    const trigger = app.button("문 열고 닫기")
    trigger.focus()
    await key(trigger, "ArrowDown", "ArrowDown")
    expect(trigger.getAttribute("aria-expanded")).toBe("true")
    await vi.waitFor(() =>
      expect(app.menu()?.contains(document.activeElement)).toBe(true)
    )
    await key(document.activeElement as HTMLElement, "3", "Digit3")
    expect(app.tool()).toBe("move")
    await key(document.activeElement as HTMLElement, "Escape", "Escape")
    await vi.waitFor(() =>
      expect(document.activeElement === trigger).toBe(true)
    )
    expect(trigger.getAttribute("aria-expanded")).toBe("false")
    await key(trigger, "1", "Digit1")
    expect(app.tool()).toBe("select")
  })
  it("blocks background digits when a door menu is open but focus is still on the trigger", async () => {
    const app = await setup()
    await app.click("문 열고 닫기")
    expect(app.button("문 열고 닫기").getAttribute("aria-expanded")).toBe(
      "true"
    )
    await key(app.button("문 열고 닫기"), "3", "Digit3")
    expect(app.tool()).toBe("move")
  })
  it("toggles individual doors with Enter and Space without changing layout or closing the menu", async () => {
    const app = await setup()
    const trigger = app.button("문 열고 닫기")
    trigger.focus()
    await key(trigger, "ArrowDown", "ArrowDown")
    await vi.waitFor(() =>
      expect(app.menu()?.contains(document.activeElement)).toBe(true)
    )
    for (let i = 0; i < app.items().length + 2; i++) {
      if (
        document.activeElement?.textContent?.includes("열기") &&
        !document.activeElement?.textContent?.includes("모두")
      )
        break
      await key(document.activeElement as HTMLElement, "ArrowDown", "ArrowDown")
    }
    expect(app.scene().dataset.highlight).toBe(app.doors[0].id)
    await key(document.activeElement as HTMLElement, "Enter", "Enter")
    expect(app.states()[app.doors[0].id]).toBe(true)
    expect(trigger.getAttribute("aria-expanded")).toBe("true")
    await key(document.activeElement as HTMLElement, " ", "Space")
    expect(app.states()[app.doors[0].id]).toBe(false)
    expect(app.undo).not.toHaveBeenCalled()
  })
  it("opens and closes all doors through keyboard-reachable bulk items", async () => {
    const app = await setup()
    const trigger = app.button("문 열고 닫기")
    trigger.focus()
    await key(trigger, "ArrowDown", "ArrowDown")
    await vi.waitFor(() =>
      expect(app.menu()?.contains(document.activeElement)).toBe(true)
    )
    async function reach(label: string) {
      for (let i = 0; i < app.items().length + 2; i++) {
        if (document.activeElement?.textContent?.trim() === label) return
        await key(
          document.activeElement as HTMLElement,
          "ArrowDown",
          "ArrowDown"
        )
      }
      throw new Error(`키보드로 ${label}에 도달하지 못했습니다`)
    }
    await reach("모두 열기")
    await key(document.activeElement as HTMLElement, "Enter", "Enter")
    expect(app.doors.every((door) => app.states()[door.id] === true)).toBe(true)
    expect(
      app
        .items()
        .find((item) => item.textContent?.trim() === "모두 열기")
        ?.getAttribute("aria-disabled")
    ).toBe("true")
    expect(trigger.getAttribute("aria-expanded")).toBe("true")
    await reach("모두 닫기")
    await key(document.activeElement as HTMLElement, " ", "Space")
    expect(app.doors.every((door) => app.states()[door.id] === false)).toBe(
      true
    )
    expect(
      app
        .items()
        .find((item) => item.textContent?.trim() === "모두 닫기")
        ?.getAttribute("aria-disabled")
    ).toBe("true")
    expect(app.undo).not.toHaveBeenCalled()
    expect(app.redo).not.toHaveBeenCalled()
    await key(document.activeElement as HTMLElement, "Escape", "Escape")
    await vi.waitFor(() =>
      expect(document.activeElement === trigger).toBe(true)
    )
  })
})
