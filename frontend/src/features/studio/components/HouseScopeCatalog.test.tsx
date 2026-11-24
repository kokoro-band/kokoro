// @vitest-environment happy-dom
import {
  act,
  createRef,
  StrictMode,
  useEffect,
  useImperativeHandle,
  useState,
} from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { ArrangeView } from "./ArrangeView"
import { useStudioController } from "../hooks/useStudioController"
import { catalog, sampleProject } from "../data"
import { roomForFurniture } from "../house-navigation"
import { placementIssues } from "../placement-issues"
import type { Project } from "../types"
import { readActiveLocalProjectRaw } from "../local-project-store"

// Only the WebGL scene boundary is replaced. UI, controller and storage are real.
vi.mock("./SceneEditor", () => ({ SceneEditor: () => <div>3D 경계</div> }))
const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function setup() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  localStorage.setItem(
    "kokoro-remodel-project-v1",
    JSON.stringify({ ...sampleProject, id: "house-test" })
  )
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const controller = createRef<ReturnType<typeof useStudioController>>()
  const roomIndex: { current: number | null } = { current: null }
  function Harness() {
    const studio = useStudioController()
    useImperativeHandle(controller, () => studio)
    const [index, setIndex] = useState<number | null>(null)
    useEffect(() => {
      roomIndex.current = index
    }, [index])
    return (
      <ArrangeView
        studio={studio}
        roomIndex={index}
        isMobile={false}
        onRoomChange={setIndex}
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
      <StrictMode>
        <QueryClientProvider client={client}>
          <SnackbarProvider>
            <Harness />
          </SnackbarProvider>
        </QueryClientProvider>
      </StrictMode>
    )
  )
  const navigator = () =>
    container.querySelector<HTMLElement>('[aria-label="방과 가구"]')!
  function button(name: string) {
    const target = [
      ...navigator().querySelectorAll<HTMLButtonElement>("button"),
    ].find(
      (item) =>
        (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name
    )
    if (!target) throw new Error(`Missing button: ${name}`)
    return target
  }
  return {
    container,
    navigator,
    button,
    controller,
    roomIndex: () => roomIndex.current,
    click: (name: string) => act(async () => button(name).click()),
    placed: () => [
      ...navigator().querySelectorAll<HTMLButtonElement>("[data-furniture-id]"),
    ],
    saved: () => JSON.parse(readActiveLocalProjectRaw()!) as Project,
  }
}

describe("catalogue and furniture list in the whole-house view", () => {
  it("still starts on the room list and enters a room from it", async () => {
    const ui = await setup()
    expect(
      ui.navigator().querySelector('[role="tab"][aria-selected="true"]')
        ?.textContent
    ).toBe("방")
    const living = [
      ...ui
        .navigator()
        .querySelectorAll<HTMLButtonElement>(".room-list button"),
    ].find((item) => item.textContent?.startsWith("거실"))!
    await act(async () => living.click())
    expect(ui.roomIndex()).toBe(
      sampleProject.room!.rooms.findIndex((room) => room.name === "거실")
    )
  })

  it("adds from the catalogue without entering a room, on free floor", async () => {
    const ui = await setup()
    await ui.click("가구 추가")
    const add = ui
      .navigator()
      .querySelectorAll<HTMLButtonElement>('button[aria-label$="집에 놓기"]')
    expect(add).toHaveLength(catalog.length)
    await ui.click("셸 체어 집에 놓기")
    expect(ui.roomIndex()).toBeNull()
    const furniture = ui.saved().furniture
    expect(furniture).toHaveLength(sampleProject.furniture.length + 1)
    expect(placementIssues(ui.saved())).toEqual([])
    expect(ui.controller.current!.selectedId).toBe(furniture.at(-1)!.id)
    expect(
      ui.container.querySelector(".inspector-identity")?.textContent
    ).toContain("셸 체어")
  })

  it("lists every placed item with its room and selects it from the list", async () => {
    const ui = await setup()
    await ui.click("놓은 가구")
    // The list groups furniture by room, so compare membership, not order.
    expect(
      ui
        .placed()
        .map((item) => item.dataset.furnitureId)
        .toSorted()
    ).toEqual(sampleProject.furniture.map((item) => item.id).toSorted())
    const rooms = sampleProject.room!.rooms
    for (const item of ui.placed()) {
      const furniture = sampleProject.furniture.find(
        ({ id }) => id === item.dataset.furnitureId
      )!
      const roomName = rooms[roomForFurniture(rooms, furniture)].name
      expect(item.closest(".layers-rooms > li")!.textContent).toContain(
        roomName
      )
      expect(item.getAttribute("aria-description")).toBe(roomName)
    }
    const chair = ui
      .placed()
      .find((item) => item.textContent?.includes("셸 체어"))!
    await act(async () => chair.click())
    expect(ui.roomIndex()).toBeNull()
    expect(ui.controller.current!.selectedId).toBe("chair-01")
    expect(chair.getAttribute("aria-pressed")).toBe("true")
  })
})

it("applies finishes to one room and the whole house and saves undo and redo", async () => {
  const ui = await setup()
  const swatch = (name: string) => {
    const input = [
      ...ui.container.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
    ].find((item) => item.labels?.[0]?.textContent?.includes(name))
    if (!input) throw new Error(`Missing swatch: ${name}`)
    return act(async () => input.click())
  }
  const savedFinishes = () => ui.saved().room?.rooms.map((room) => room.finish)
  await ui.click("마감재")
  await swatch("강마루 오크")
  expect(savedFinishes()).toEqual(
    sampleProject.room!.rooms.map(() => ({ floor: "oak-plank" }))
  )
  const scope = ui.container.querySelector<HTMLSelectElement>(
    'select[aria-label="마감재 적용 범위"]'
  )!
  await act(async () => {
    scope.value = "0"
    scope.dispatchEvent(new Event("change", { bubbles: true }))
  })
  expect(ui.roomIndex()).toBe(0)
  await swatch("세이지 페인트")
  expect(savedFinishes()?.[0]).toEqual({
    floor: "oak-plank",
    wall: "sage-paint",
  })
  expect(savedFinishes()?.slice(1)).toEqual(
    sampleProject.room!.rooms.slice(1).map(() => ({ floor: "oak-plank" }))
  )
  await act(async () => ui.controller.current!.undo())
  expect(savedFinishes()?.[0]).toEqual({ floor: "oak-plank" })
  await act(async () => ui.controller.current!.redo())
  expect(savedFinishes()?.[0]).toEqual({
    floor: "oak-plank",
    wall: "sage-paint",
  })
  const wallOptions = ui.container.querySelectorAll('[role="radiogroup"]')[1]
  const reset = [
    ...wallOptions.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
  ].find((item) => item.labels?.[0]?.textContent?.includes("기본 마감"))
  await act(async () => reset?.click())
  expect(savedFinishes()?.[0]).toEqual({ floor: "oak-plank" })
})
