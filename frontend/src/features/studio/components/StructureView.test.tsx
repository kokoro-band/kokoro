// @vitest-environment happy-dom
import { act, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  applyPlanPoses,
  type PlanPoseTransform,
} from "@/features/home/plan-transform"
import { sampleProject } from "../data"
import { placementIssues } from "../placement-issues"
import { addOpening, buildRoomModel } from "../room-builder"
import { sampleRoom } from "../sample-room"
import type { RoomModel } from "../types"
import { StructureWorkspace } from "./StructureView"
import { SnackbarProvider } from "seed-design/ui/snackbar"

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function fixture() {
  return buildRoomModel(
    {
      rooms: [{ id: "living", name: "거실", x: 0, z: 0, width: 4, depth: 4 }],
      wallHeight: 2.4,
    },
    []
  )
}

function setup(room: RoomModel = fixture()) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal(
    "DOMPoint",
    class {
      x: number
      y: number
      constructor(x: number, y: number) {
        this.x = x
        this.y = y
      }
      matrixTransform() {
        return { x: this.x / 10, y: this.y / 10 }
      }
    }
  )
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  const apply =
    vi.fn<(model: RoomModel, poses?: readonly PlanPoseTransform[]) => void>()
  const dirty = vi.fn()
  function render(active = true, saving = false, nextRoom = room) {
    act(() =>
      root.render(
        <StrictMode>
          <SnackbarProvider>
            <StructureWorkspace
              draftKey={JSON.stringify(nextRoom)}
              room={nextRoom}
              active={active}
              saving={saving}
              onApply={apply}
              onDirtyChange={dirty}
            />
          </SnackbarProvider>
        </StrictMode>
      )
    )
  }
  render()
  cleanups.push(() => {
    act(() => root.unmount())
    container.remove()
  })
  const svg = container.querySelector("svg.plan-surface")!
  Object.assign(svg, {
    getScreenCTM: () => ({ inverse: () => ({}) }),
    createSVGPoint: () => ({
      x: 0,
      y: 0,
      matrixTransform() {
        return { x: this.x / 10, y: this.y / 10 }
      },
    }),
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => false,
  })
  function button(name: string) {
    const found = [
      ...container.querySelectorAll<HTMLButtonElement>("button"),
    ].find(
      (item) =>
        (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name
    )
    if (!found) throw new Error(`Missing button: ${name}`)
    return found
  }
  function input(name: string) {
    const found = [
      ...container.querySelectorAll<HTMLInputElement>("input"),
    ].find(
      (item) =>
        document.getElementById(item.getAttribute("aria-labelledby") ?? "")
          ?.textContent === name
    )
    if (!found) throw new Error(`Missing input: ${name}`)
    return found
  }
  function click(name: string) {
    act(() => button(name).click())
  }
  function key(target: Element, key: string, code = key) {
    act(() => {
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          code,
          bubbles: true,
          cancelable: true,
        })
      )
      target.dispatchEvent(
        new KeyboardEvent("keyup", { key, code, bubbles: true })
      )
    })
  }
  function pointer(
    target: Element,
    type: string,
    x: number,
    y: number,
    shiftKey = false
  ) {
    act(() => {
      target.dispatchEvent(
        new PointerEvent(type, {
          shiftKey,
          clientX: x * 10,
          clientY: y * 10,
          pointerId: 1,
          isPrimary: true,
          button: 0,
          bubbles: true,
          cancelable: true,
        })
      )
    })
  }
  function type(name: string, value: string) {
    const target = input(name)
    act(() => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!.call(target, value)
      target.dispatchEvent(new Event("input", { bubbles: true }))
    })
  }
  function topWall() {
    const found = [...svg.querySelectorAll("line.plan-wall")].find(
      (line) =>
        line.getAttribute("y1") === "0" && line.getAttribute("y2") === "0"
    )
    if (!found) throw new Error("Missing top wall")
    return found
  }
  return {
    container,
    svg,
    apply,
    dirty,
    render,
    button,
    input,
    click,
    key,
    pointer,
    type,
    topWall,
  }
}

describe("StructureView real UI transactions", () => {
  it("applies the visible room name and dimensions without mutating the source", () => {
    const initial = fixture()
    const ui = setup(initial)
    expect(ui.button("구조 저장").disabled).toBe(true)
    ui.type("이름", "작업실")
    ui.type("가로", "5.2")
    ui.key(ui.input("가로"), "Enter")
    expect(ui.svg.querySelector('[aria-label="작업실 선택"]')).not.toBeNull()
    expect(ui.dirty).toHaveBeenLastCalledWith(true)
    ui.click("구조 저장")
    const saved = ui.apply.mock.calls[0][0]
    expect(saved.rooms[0].name).toBe("작업실")
    expect(saved.bounds).toEqual({ width: 5.2, depth: 4 })
    expect(initial.rooms[0].name).toBe("거실")
    expect(initial.bounds.width).toBe(4)
  })

  it("reverts edits and restores the original clean structure", () => {
    const ui = setup()
    ui.type("이름", "작업실")
    ui.type("가로", "5")
    ui.key(ui.input("가로"), "Enter")
    ui.click("되돌리기")
    expect(ui.input("이름").value).toBe("거실")
    expect(ui.input("가로").value).toBe("4.0")
    expect(ui.button("구조 저장").disabled).toBe(true)
    expect(ui.dirty).toHaveBeenLastCalledWith(false)
    expect(ui.apply).not.toHaveBeenCalled()
  })

  it("splits a room and merges the shared wall with undo and redo", () => {
    const ui = setup()
    ui.click("나누기")
    ui.pointer(ui.svg.querySelector(".plan-room")!, "pointerdown", 2, 2)
    expect(ui.svg.querySelectorAll(".plan-room")).toHaveLength(2)
    ui.click("구조 저장")
    expect(ui.apply.mock.calls[0][0].rooms).toHaveLength(2)
    expect(ui.apply.mock.calls[0][0].bounds).toEqual({ width: 4, depth: 4 })
    ui.click("합치기")
    const shared = [...ui.svg.querySelectorAll(".plan-wall")].find(
      (wall) =>
        wall.getAttribute("x1") === "2" && wall.getAttribute("x2") === "2"
    )!
    ui.pointer(shared, "pointerdown", 2, 2)
    expect(ui.svg.querySelectorAll(".plan-room")).toHaveLength(1)
    ui.click("실행 취소")
    expect(ui.svg.querySelectorAll(".plan-room")).toHaveLength(2)
    ui.click("다시 실행")
    expect(ui.svg.querySelectorAll(".plan-room")).toHaveLength(1)
  })

  it.each(["door", "window"] as const)(
    "adds, resizes, moves and deletes a %s through the UI",
    (type) => {
      const ui = setup()
      ui.click("문·창")
      if (type === "window") ui.click("창")
      ui.pointer(ui.topWall(), "pointerdown", 2, 0)
      const opening = ui.svg.querySelector(".plan-opening")!
      ui.key(opening, "Enter")
      ui.type("폭", "1.2")
      ui.key(ui.input("폭"), "Enter")
      ui.type("벽 시작점에서 거리", "0.5")
      ui.key(ui.input("벽 시작점에서 거리"), "Enter")
      ui.click("구조 저장")
      expect(ui.apply.mock.calls[0][0].openings).toEqual([
        expect.objectContaining({ type, from: 0.5, to: 1.7 }),
      ])
      ui.click("삭제")
      expect(ui.svg.querySelectorAll(".plan-opening")).toHaveLength(0)
      ui.click("실행 취소")
      expect(ui.svg.querySelectorAll(".plan-opening")).toHaveLength(1)
      ui.click("다시 실행")
      expect(ui.svg.querySelectorAll(".plan-opening")).toHaveLength(0)
    }
  )

  it("keeps existing openings when changing room size", () => {
    const initial = fixture()
    const top = initial.walls.find(
      (wall) => wall.a[1] === 0 && wall.b[1] === 0
    )!
    const ui = setup(addOpening(initial, top.id, "window", 2))
    ui.type("가로", "5")
    ui.key(ui.input("가로"), "Enter")
    ui.click("구조 저장")
    const saved = ui.apply.mock.calls[0][0]
    expect(saved.bounds.width).toBe(5)
    expect(saved.openings).toHaveLength(1)
    expect(
      saved.walls.some((wall) => wall.id === saved.openings[0].wallId)
    ).toBe(true)
    expect(saved.openings[0].to - saved.openings[0].from).toBeCloseTo(1.5)
  })

  it("applies deletion of an existing opening and restores it with undo", () => {
    const initial = fixture()
    const top = initial.walls.find(
      (wall) => wall.a[1] === 0 && wall.b[1] === 0
    )!
    const ui = setup(addOpening(initial, top.id, "door", 2))
    ui.key(ui.svg.querySelector(".plan-opening")!, "Enter")
    ui.click("삭제")
    ui.click("구조 저장")
    expect(ui.apply).toHaveBeenCalledTimes(1)
    expect(ui.apply.mock.calls[0][0].openings).toEqual([])
    ui.click("실행 취소")
    expect(ui.svg.querySelectorAll(".plan-opening")).toHaveLength(1)
    expect(ui.button("구조 저장").disabled).toBe(true)
  })

  it.each(["pointercancel", "Escape"])(
    "cancels resize via %s and preserves redo",
    (cancel) => {
      const ui = setup()
      ui.type("이름", "작업실")
      ui.click("실행 취소")
      ui.pointer(
        ui.svg.querySelector('[aria-label$=" e 크기 조절"]')!,
        "pointerdown",
        4,
        2
      )
      ui.pointer(ui.svg, "pointermove", 5, 2)
      expect(ui.input("가로").value).toBe("5.0")
      expect(ui.button("구조 저장").disabled).toBe(true)
      if (cancel === "Escape") ui.key(document.body, "Escape")
      else ui.pointer(ui.svg, cancel, 5, 2)
      expect(ui.input("가로").value).toBe("4.0")
      expect(ui.button("다시 실행").disabled).toBe(false)
      ui.click("다시 실행")
      expect(ui.input("이름").value).toBe("작업실")
      expect(ui.apply).not.toHaveBeenCalled()
    }
  )

  it("commits a completed resize once and undoes the whole gesture", () => {
    const ui = setup()
    ui.pointer(
      ui.svg.querySelector('[aria-label$=" e 크기 조절"]')!,
      "pointerdown",
      4,
      2
    )
    ui.pointer(ui.svg, "pointermove", 5, 2)
    ui.pointer(ui.svg, "pointermove", 6, 2)
    ui.pointer(ui.svg, "pointerup", 6, 2)
    ui.click("구조 저장")
    expect(ui.apply.mock.calls[0][0].bounds.width).toBe(6)
    ui.click("실행 취소")
    expect(ui.input("가로").value).toBe("4.0")
    expect(ui.button("실행 취소").disabled).toBe(true)
  })

  it.each(["saving", "inactive"])("ignores canvas edits when %s", (mode) => {
    const ui = setup()
    ui.click("나누기")
    ui.render(mode !== "inactive", mode === "saving")
    ui.pointer(ui.svg.querySelector(".plan-room")!, "pointerdown", 2, 2)
    expect(ui.svg.querySelectorAll(".plan-room")).toHaveLength(1)
    expect(ui.button("실행 취소").disabled).toBe(true)
    expect(ui.apply).not.toHaveBeenCalled()
    if (mode === "saving")
      expect(ui.container.querySelector("aside")?.hasAttribute("inert")).toBe(
        true
      )
  })

  it("preserves redo when merging an exterior wall changes nothing", () => {
    const ui = setup()
    ui.type("이름", "작업실")
    ui.click("실행 취소")
    expect(ui.button("다시 실행").disabled).toBe(false)
    ui.click("합치기")
    ui.pointer(ui.topWall(), "pointerdown", 2, 0)
    expect(ui.button("실행 취소").disabled).toBe(true)
    expect(ui.button("다시 실행").disabled).toBe(false)
    ui.click("다시 실행")
    expect(ui.input("이름").value).toBe("작업실")
  })

  it("preserves redo when a new door overlaps an existing door", () => {
    const initial = fixture()
    const top = initial.walls.find(
      (wall) => wall.a[1] === 0 && wall.b[1] === 0
    )!
    const ui = setup(addOpening(initial, top.id, "door", 2))
    ui.type("이름", "작업실")
    ui.click("실행 취소")
    ui.click("문·창")
    ui.pointer(ui.topWall(), "pointerdown", 2, 0)
    expect(ui.svg.querySelectorAll(".plan-opening")).toHaveLength(1)
    expect(ui.button("실행 취소").disabled).toBe(true)
    expect(ui.button("다시 실행").disabled).toBe(false)
  })
})

describe("StructureView drawing tools", () => {
  it("snaps measurements to wall endpoints, edges and grid, with Shift axis lock", () => {
    const ui = setup()
    ui.key(document.body, "m", "KeyM")
    expect(ui.button("측정").getAttribute("aria-pressed")).toBe("true")
    ui.pointer(ui.svg, "pointerdown", 0.04, 0.04)
    ui.pointer(ui.svg, "pointerdown", 2.04, 0.05)
    expect(
      ui.container.querySelector('[aria-live="polite"]')?.textContent
    ).toContain("2.04 m")
    ui.pointer(ui.svg, "pointerdown", 1.03, 1.06)
    ui.pointer(ui.svg, "pointerdown", 3.22, 2.04, true)
    expect(
      ui.container.querySelector('[aria-live="polite"]')?.textContent
    ).toContain("2.2 m")
    expect(ui.svg.querySelectorAll(".plan-measurement")).toHaveLength(2)
    expect(ui.button("구조 저장").disabled).toBe(true)
    ui.key(document.body, "Delete")
    expect(ui.svg.querySelectorAll(".plan-measurement")).toHaveLength(1)
    ui.click("측정 1 삭제")
    expect(ui.svg.querySelectorAll(".plan-measurement")).toHaveLength(0)
  })

  it("creates a guide by click and snaps a resize to it", () => {
    const ui = setup()
    ui.click("가이드선")
    ui.pointer(ui.svg, "pointerdown", 5.2, 2)
    expect(ui.svg.querySelector(".plan-guide")?.getAttribute("x1")).toBe("5.2")
    ui.click("이동")
    ui.pointer(
      ui.svg.querySelector('[aria-label$=" e 크기 조절"]')!,
      "pointerdown",
      4,
      2
    )
    ui.pointer(ui.svg, "pointerup", 5, 2)
    expect(ui.input("가로").value).toBe("5.2")
    ui.click("가이드선 표시")
    expect(ui.svg.querySelector(".plan-guide")).toBeNull()
    ui.click("가이드선")
    ui.click("모두 지우기")
    ui.click("가이드선 표시")
    expect(ui.svg.querySelector(".plan-guide")).toBeNull()
  })

  it("drags a horizontal guide from the ruler and snaps a room move", () => {
    const room = buildRoomModel({
      rooms: [
        { id: "a", name: "거실", x: 0, z: 0, width: 4, depth: 4 },
        { id: "b", name: "침실", x: 4, z: 0, width: 2, depth: 2 },
      ],
      wallHeight: 2.4,
    })
    const ui = setup(room)
    ui.pointer(
      ui.svg.querySelector(".plan-rulers rect")!,
      "pointerdown",
      5,
      -0.5
    )
    ui.pointer(ui.svg, "pointermove", 5, 1.6)
    ui.pointer(ui.svg, "pointerup", 5, 1.6)
    expect(ui.svg.querySelector(".plan-guide")?.getAttribute("y1")).toBe("1.6")
    const bedroom = ui.svg.querySelector('[aria-label="침실 선택"]')!
    ui.pointer(bedroom, "pointerdown", 5, 0.8)
    ui.pointer(ui.svg, "pointerup", 5, 2.22)
    ui.click("구조 저장")
    expect(ui.apply.mock.calls[0][0].rooms[1].polygon).toContainEqual([4, 1.6])
  })

  it("edits an annotation endpoint and keeps annotations through a room save", () => {
    const ui = setup()
    ui.click("측정")
    ui.pointer(ui.svg, "pointerdown", 1, 1)
    ui.pointer(ui.svg, "pointerdown", 3, 1)
    const handles = ui.svg.querySelectorAll(".plan-measurement-handle")
    ui.pointer(handles[1], "pointerdown", 3, 1)
    ui.pointer(ui.svg, "pointerup", 3.5, 1)
    expect(
      ui.container.querySelector('[aria-live="polite"]')?.textContent
    ).toContain("2.5 m")
    ui.type("이름", "작업실")
    ui.click("구조 저장")
    ui.render(true, false, ui.apply.mock.calls[0][0])
    expect(
      ui.container.querySelector(".plan-measurement")?.textContent
    ).toContain("2.5 m")
  })

  it("labels the exterior walls and room spans only while dimensions are enabled", () => {
    const room = buildRoomModel({
      rooms: [
        { id: "a", name: "거실", x: 0, z: 0, width: 4, depth: 3 },
        { id: "b", name: "침실", x: 4, z: 0, width: 2, depth: 3 },
      ],
      wallHeight: 2.4,
    })
    const ui = setup(room)
    ui.click("치수 표시")
    const labels = (which: string) =>
      [...ui.svg.querySelectorAll(which)].map((node) => node.textContent)
    expect(labels(".plan-wall-dimension").sort()).toEqual([
      "3 m",
      "3 m",
      "6 m",
      "6 m",
    ])
    expect(labels(".plan-room-dimension")).toEqual(["4 m", "3 m", "2 m", "3 m"])
    ui.click("치수 표시")
    expect(labels(".plan-wall-dimension")).toEqual([])
  })

  it("inspects floor and net wall quantities, then the wall and its window", () => {
    const model = fixture()
    const wall = model.walls.find(({ a, b }) => a[1] === 0 && b[1] === 0)!
    const ui = setup(addOpening(model, wall.id, "window", 2))
    const stats = () =>
      new Map(
        [...ui.container.querySelectorAll(".structure-inspector dt")].map(
          (node) => [node.textContent, node.nextElementSibling?.textContent]
        )
      )
    expect(stats().get("바닥 면적")).toBe("16 ㎡ · 4.8평")
    expect(stats().get("벽 면적")).toBe("36.6 ㎡")
    expect(stats().get("둘레")).toBe("16 m")
    expect(stats().get("창문")).toBe("1개")
    ui.pointer(ui.topWall(), "pointerdown", 0.5, 0)
    expect(stats().get("벽 길이")).toBe("4 m")
    expect(stats().get("벽 두께")).toBe("0.2 m")
    ui.key(ui.svg.querySelector(".plan-opening")!, "Enter")
    expect(stats().get("아랫면 높이")).toBe("0.9 m")
    expect(stats().get("윗면 높이")).toBe("2.1 m")
  })

  it("keeps an overlapping draft out of the apply flow after reorientation", () => {
    const room = buildRoomModel({
      rooms: [
        { id: "a", name: "거실", x: 0, z: 0, width: 4, depth: 4 },
        { id: "b", name: "침실", x: 4, z: 0, width: 2, depth: 2 },
      ],
      wallHeight: 2.4,
    })
    const ui = setup(room)
    const bedroom = ui.svg.querySelector('[aria-label="침실 선택"]')!
    ui.pointer(bedroom, "pointerdown", 5, 1)
    ui.pointer(ui.svg, "pointerup", 4, 1)
    expect(ui.button("구조 저장").disabled).toBe(true)
    ui.click("평면 회전")
    expect(ui.button("구조 저장").disabled).toBe(true)
  })

  it("rotates the saved plan with legacy wall IDs and supports undo and redo", () => {
    const ui = setup(sampleRoom)
    ui.click("평면 회전")
    expect(ui.svg.querySelectorAll(".plan-opening")).toHaveLength(
      sampleRoom.openings.length
    )
    ui.click("실행 취소")
    expect(ui.button("구조 저장").disabled).toBe(true)
    ui.click("다시 실행")
    ui.click("좌우 반전")
    ui.click("구조 저장")
    const [room, poses] = ui.apply.mock.calls[0]
    const furniture = applyPlanPoses(sampleProject.furniture, poses ?? [])
    expect(room.bounds).toEqual({ width: 6.4, depth: 10.4 })
    expect(room.openings).toHaveLength(sampleRoom.openings.length)
    expect(poses).toHaveLength(2)
    expect(furniture[0]).toMatchObject({
      x: sampleProject.furniture[0].z,
      z: sampleProject.furniture[0].x,
    })
    expect(placementIssues({ ...sampleProject, room, furniture })).toEqual(
      placementIssues(sampleProject)
    )
  })
})

describe("blank structure", () => {
  it("starts at the selected floor's height", () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    const container = document.createElement("div")
    document.body.append(container)
    const root = createRoot(container)
    cleanups.push(() => {
      act(() => root.unmount())
      container.remove()
    })
    const apply = vi.fn<(model: RoomModel) => void>()
    act(() =>
      root.render(
        <SnackbarProvider>
          <StructureWorkspace
            draftKey="blank"
            wallHeight={2}
            active
            saving={false}
            onApply={apply}
            onDirtyChange={() => {}}
          />
        </SnackbarProvider>
      )
    )
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (item) => item.textContent?.trim() === name
      )!
    act(() => button("빈 집에서 그리기").click())
    act(() => button("이 구조로 시작").click())
    expect(apply.mock.calls[0]?.[0].wallHeight).toBe(2)
  })

  it("does not start a blank structure while the project is saving", () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
    const container = document.createElement("div")
    document.body.append(container)
    const root = createRoot(container)
    cleanups.push(() => {
      act(() => root.unmount())
      container.remove()
    })
    act(() =>
      root.render(
        <SnackbarProvider>
          <StructureWorkspace
            draftKey="blank"
            active
            saving
            onApply={() => {}}
            onDirtyChange={() => {}}
          />
        </SnackbarProvider>
      )
    )
    const button = (name: string) =>
      [...container.querySelectorAll<HTMLButtonElement>("button")].find(
        (item) => item.textContent?.trim() === name
      )!
    expect(button("도면 이미지로 시작").disabled).toBe(true)
    expect(button("빈 집에서 그리기").disabled).toBe(true)
  })
})
