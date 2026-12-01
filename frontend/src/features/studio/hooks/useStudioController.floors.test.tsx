// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { sampleProject } from "../data"

import { floorList } from "../floors"
import type { Project } from "../types"
import { useStudioController } from "./useStudioController"

const mode = vi.hoisted(() => ({ server: false }))
vi.mock("../project-api", async (original) => ({
  ...(await original<object>()),
  get isServerMode() {
    return mode.server
  },
}))
const values = new Map<string, string>()
const cleanups: (() => void)[] = []
beforeEach(() => {
  vi.resetAllMocks()
  mode.server = false
  values.clear()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve()
  })
}
function stored(): Project {
  return JSON.parse(values.get("kokoro-remodel-project-v1")!)
}
async function setup() {
  const result: { current?: ReturnType<typeof useStudioController> } = {}
  function Harness() {
    Object.assign(result, { current: useStudioController() })
    return null
  }
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  cleanups.push(() => {
    act(() => root.unmount())
    client.clear()
    container.remove()
  })
  act(() =>
    root.render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <Harness />
        </QueryClientProvider>
      </StrictMode>
    )
  )
  await flush()
  return () => result.current!
}

async function withUpperFloor() {
  const app = await setup()
  await act(() => app().addFloor({ copyOutline: true }))
  await flush()
  const [first, upper] = app().floors
  return { app, first, upper }
}

describe("floor management in the editor", () => {
  it("adds a floor, selects it and keeps each floor's furniture separate", async () => {
    const { app, first, upper } = await withUpperFloor()
    expect(app().floors.map((floor) => floor.name)).toEqual(["1층", "2층"])
    expect(app().activeFloorId).toBe(upper.id)
    expect(app().project.furniture).toEqual([])
    expect(app().project.room?.outline).toEqual(sampleProject.room!.outline)

    await act(() => app().addFurniture("chair-shell"))
    await flush()
    expect(app().project.furniture).toHaveLength(1)

    await act(() => app().selectFloor(first.id))
    await flush()
    expect(app().project.furniture).toEqual(sampleProject.furniture)

    const saved = stored()
    expect(saved.furniture).toEqual(sampleProject.furniture)
    expect(saved.floors?.[1].furniture).toHaveLength(1)
    expect(saved.floors?.[1].furniture?.[0].catalogId).toBe("chair-shell")
  })

  it("renames, reorders, sets the height of and deletes floors, saving each change", async () => {
    const { app, first, upper } = await withUpperFloor()
    await act(() => app().renameFloor(upper.id, "다락"))
    await act(() => app().moveFloor(upper.id, -1))
    await flush()
    expect(stored().floors?.map((floor) => floor.name)).toEqual(["다락", "1층"])
    expect(stored().furniture).toEqual([])
    expect(stored().floors?.[1].furniture).toEqual(sampleProject.furniture)

    await act(() => app().setFloorHeight(first.id, 2.3))
    await flush()
    expect(stored().floors?.[1].room?.wallHeight).toBe(2.3)

    await act(() => app().deleteFloor(upper.id))
    await flush()
    expect(floorList(stored())).toHaveLength(1)
    expect(stored().furniture).toEqual(sampleProject.furniture)
    expect(app().activeFloorId).toBe(first.id)
    expect(app().canUndo).toBe(false)
  })
})
