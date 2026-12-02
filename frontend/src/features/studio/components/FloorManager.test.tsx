// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test"

import type { ProjectFloor } from "../types"
import { FloorManager } from "./FloorManager"

const floors: ProjectFloor[] = [
  { id: "floor-1", name: "1층", elevation: 0, height: 2.3 },
  { id: "floor-attic", name: "다락", elevation: 2.3, height: 2.1 },
]

const handlers = {
  onSelect: vi.fn(),
  onAdd: vi.fn(),
  onRename: vi.fn(),
  onMove: vi.fn(),
  onHeightChange: vi.fn(),
  onDelete: vi.fn(),
  onGhostChange: vi.fn(),
}

const cleanups: (() => void)[] = []
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  Object.values(handlers).forEach((handler) => handler.mockReset())
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
})

async function render(disabled = false) {
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    container.remove()
  })
  const draw = (locked: boolean) =>
    act(async () =>
      root.render(
        <FloorManager
          floors={floors}
          activeFloorId="floor-1"
          ghostFloors
          disabled={locked}
          {...handlers}
        />
      )
    )
  await draw(disabled)
  return Object.assign(container, { draw })
}

function button(name: string) {
  return [...document.querySelectorAll("button")].find(
    (element) =>
      element.getAttribute("aria-label") === name ||
      element.textContent?.trim() === name
  )!
}

async function click(element: Element) {
  await act(async () => {
    element.dispatchEvent(new MouseEvent("click", { bubbles: true }))
  })
}

function menuItem(name: string) {
  return [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (node) => node.textContent?.includes(name)
  )
}

async function openMenu() {
  await click(button("편집할 층: 1층"))
}

async function openManager() {
  await openMenu()
  await click(menuItem("층 관리")!)
}

it("shows the floor as one menu button and picks another floor from it", async () => {
  await render()
  const trigger = button("편집할 층: 1층")
  expect(trigger.textContent).toContain("1층")
  expect(button("층 관리")).toBeUndefined()
  await openMenu()
  expect(menuItem("1층")?.getAttribute("aria-current")).toBe("true")
  await click(menuItem("다락")!)
  expect(handlers.onSelect).toHaveBeenCalledWith("floor-attic")
})

it("adds, reorders and deletes floors from the 층 관리 dialog", async () => {
  await render()
  await openManager()
  expect(document.body.textContent).toContain("바닥 높이 2.3 m")

  await click(button("다락 아래로"))
  expect(handlers.onMove).toHaveBeenCalledWith("floor-attic", -1)

  vi.stubGlobal(
    "confirm",
    vi.fn(() => false)
  )
  await click(button("다락 삭제"))
  expect(handlers.onDelete).not.toHaveBeenCalled()
  vi.stubGlobal(
    "confirm",
    vi.fn(() => true)
  )
  await click(button("다락 삭제"))
  expect(handlers.onDelete).toHaveBeenCalledWith("floor-attic")

  await click(button("층 추가"))
  expect(handlers.onAdd).toHaveBeenCalledWith({ copyOutline: false })
})

it("renames a floor when the name field is committed", async () => {
  await render()
  await openManager()
  const input = [...document.querySelectorAll("input")].find(
    (element) => element.value === "다락"
  )!
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )!.set!.call(input, "옥탑")
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
  await act(async () => {
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
    )
  })
  expect(handlers.onRename).toHaveBeenCalledWith("floor-attic", "옥탑")
})

it("cannot change floors while disabled", async () => {
  await render(true)
  expect(button("편집할 층: 1층").disabled).toBe(true)
  expect(handlers.onSelect).not.toHaveBeenCalled()
})

it("locks the floor fields while a floor change is saving", async () => {
  const view = await render()
  await openManager()
  await view.draw(true)
  const fields = [
    ...document.querySelectorAll<HTMLInputElement>(".floor-row input"),
  ]
  expect(fields.length).toBeGreaterThan(0)
  expect(fields.every((field) => field.disabled)).toBe(true)
})
