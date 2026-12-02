// @vitest-environment happy-dom
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { act, StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import { sampleProject } from "../data"
import { floorEntries, floorList } from "../floors"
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
  const id = values.get("kokoro-active-local-project-v1")
  return JSON.parse(values.get(`kokoro-project-v2:${id}`)!)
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

  it("undoes an upper-floor edit after switching floors by returning to that floor", async () => {
    const { app, first, upper } = await withUpperFloor()
    await act(() => app().addFurniture("chair-shell"))
    await flush()
    await act(() => app().selectFloor(first.id))
    await flush()

    act(() => app().undo())
    await flush()
    expect(app().activeFloorId).toBe(upper.id)
    expect(app().project.furniture).toHaveLength(1)

    act(() => app().undo())
    await flush()
    expect(app().project.furniture).toEqual([])
    expect(stored().floors?.[1].furniture).toEqual([])
    expect(stored().furniture).toEqual(sampleProject.furniture)

    act(() => app().redo())
    await flush()
    expect(app().project.furniture).toHaveLength(1)
    act(() => app().redo())
    await flush()
    expect(app().activeFloorId).toBe(first.id)
    expect(app().project.furniture).toEqual(sampleProject.furniture)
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

  it("applies a chat command to the selected floor only", async () => {
    const { app } = await withUpperFloor()
    act(() => app().sendMessage("침대 놓아줘"))
    await flush()
    await flush()
    expect(app().project.furniture.map((item) => item.catalogId)).toEqual([
      "bed-linen",
    ])
    const [lower, upper] = floorEntries(stored())
    expect(lower.furniture).toEqual(sampleProject.furniture)
    expect(upper.furniture.map((item) => item.catalogId)).toEqual(["bed-linen"])
  })

  it("can add the floor again after browser storage refused it", async () => {
    const app = await setup()
    const setItem = (key: string, value: string) => values.set(key, value)
    let refuse = true
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (refuse && key.startsWith("kokoro-project-v2:"))
          throw new DOMException("full", "QuotaExceededError")
        setItem(key, value)
      },
      removeItem: (key: string) => values.delete(key),
    })
    expect(await act(() => app().addFloor({ copyOutline: false }))).toBe(false)
    await flush()
    expect(app().floors).toHaveLength(1)
    refuse = false
    expect(await act(() => app().addFloor({ copyOutline: false }))).toBe(true)
    await flush()
    expect(stored().floors).toHaveLength(2)
  })

  it("switches floors after the structure draft was discarded", async () => {
    const { app, first } = await withUpperFloor()
    act(() => app().rememberRoomDraft(sampleProject.room!))
    expect(await act(() => app().selectFloor(first.id))).toBe(true)
    expect(app().activeFloorId).toBe(first.id)
  })

  it("asks before undoing a floor switch over a structure draft", async () => {
    const { app, upper } = await withUpperFloor()
    act(() => app().rememberRoomDraft(sampleProject.room!))
    vi.stubGlobal("confirm", () => false)
    act(() => app().undo())
    await flush()
    expect(app().activeFloorId).toBe(upper.id)
    vi.stubGlobal("confirm", () => true)
    act(() => app().undo())
    await flush()
    expect(app().activeFloorId).not.toBe(upper.id)
  })

  it("saves in this browser while offline", async () => {
    const app = await setup()
    onlineManager.setOnline(false)
    try {
      await act(() => app().addFurniture("chair-shell"))
      await flush()
      expect(stored().furniture).toHaveLength(
        sampleProject.furniture.length + 1
      )
    } finally {
      onlineManager.setOnline(true)
    }
  })

  it("ignores undo while furniture is being dragged", async () => {
    const { app, upper } = await withUpperFloor()
    await act(() => app().addFurniture("chair-shell"))
    await flush()
    const [chair] = app().project.furniture
    act(() => {
      app().moveFurniture(chair.id, chair.x + 0.2, chair.z)
    })
    act(() => app().undo())
    await flush()
    expect(app().activeFloorId).toBe(upper.id)
    expect(app().project.furniture).toHaveLength(1)
  })

  it("does not undo a floor switch while a layout command is running", async () => {
    const { app, upper } = await withUpperFloor()
    act(() => app().sendMessage("침대 놓아줘"))
    act(() => app().undo())
    await flush()
    await flush()
    expect(app().activeFloorId).toBe(upper.id)
    act(() => app().undo())
    await flush()
    act(() => app().undo())
    await flush()
    expect(stored().furniture).toEqual(sampleProject.furniture)
  })

  it("keeps an upload on its floor even when saving during it", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    try {
      const { app, upper } = await withUpperFloor()
      act(() =>
        app().uploadFloorPlan(
          new File(["plan"], "plan.png", { type: "image/png" })
        )
      )
      act(() => app().saveProject())
      await flush()
      act(() => app().undo())
      await flush()
      expect(app().activeFloorId).toBe(upper.id)
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await flush()
      expect(stored().room).toEqual(sampleProject.room)
    } finally {
      vi.useRealTimers()
    }
  })

  it("does not group furniture while a floor change waits", async () => {
    const app = await setup()
    const [a, b] = sampleProject.furniture
    act(() => app().selectFurnitureMany([a.id, b.id]))
    let renaming!: Promise<boolean>
    act(() => {
      renaming = app().renameFloor(app().activeFloorId, "지상층")
      app().editSelection("group", null, undefined, [a.id, b.id])
    })
    await act(() => renaming)
    await flush()
    expect(app().canUngroup).toBe(false)
  })

  it("still undoes after a finish could not be saved", async () => {
    const app = await setup()
    await act(() => app().addFurniture("chair-shell"))
    await flush()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError")
      },
      removeItem: (key: string) => values.delete(key),
    })
    act(() => {
      app().setRoomFinish(null, "floorFinish", "walnut")
    })
    await flush()
    act(() => app().undo())
    await flush()
    expect(app().project.room?.rooms.every((room) => !room.floorFinish)).toBe(
      true
    )
  })

  function refuseStorage() {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError")
      },
      removeItem: (key: string) => values.delete(key),
    })
  }

  function allowStorage() {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    })
  }

  it("lets floors change again after undoing a finish that could not be saved", async () => {
    const { app, first } = await withUpperFloor()
    refuseStorage()
    act(() => {
      app().setRoomFinish(null, "floorFinish", "walnut")
    })
    await flush()
    act(() => app().undo())
    await flush()
    allowStorage()
    expect(await act(() => app().selectFloor(first.id))).toBe(true)
  })

  it("does not replace the plan with an upload while a finish is unsaved", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] })
    try {
      const { app } = await withUpperFloor()
      refuseStorage()
      act(() => {
        app().setRoomFinish(null, "floorFinish", "walnut")
      })
      await flush()
      allowStorage()
      act(() =>
        app().uploadFloorPlan(
          new File(["plan"], "plan.png", { type: "image/png" })
        )
      )
      await act(() => vi.advanceTimersByTimeAsync(1000))
      await flush()
      expect(app().project.room?.openings).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it("restarts the structure editor when a floor change drops its draft", async () => {
    const app = await setup()
    act(() => app().rememberRoomDraft(sampleProject.room!))
    const epoch = app().editorEpoch
    await act(() => app().renameFloor(app().activeFloorId, "지상층"))
    await flush()
    expect(app().editorEpoch).not.toBe(epoch)
  })

  it("stops with a conflict instead of overwriting a floor saved in another tab", async () => {
    const app = await setup()
    await act(() => app().addFurniture("chair-shell"))
    await flush()
    const other = JSON.parse(
      values.get(`kokoro-project-v2:${app().project.id}`)!
    )
    values.set(
      `kokoro-project-v2:${app().project.id}`,
      JSON.stringify({
        ...other,
        revision: (other.revision ?? 0) + 1,
        floors: [
          { id: "floor-1", name: "1층", elevation: 0, height: 2.4 },
          { id: "floor-up", name: "2층", elevation: 2.4, height: 2.4 },
        ],
      })
    )
    await act(() => app().addFurniture("chair-shell"))
    await flush()
    expect(app().conflict).toBeTruthy()
    expect(stored().floors).toHaveLength(2)
    await act(() => app().loadConflictLatest())
    await flush()
    expect(app().conflict?.latest?.floors).toHaveLength(2)
  })
})
