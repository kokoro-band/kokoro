// @vitest-environment happy-dom
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test"
import { ApiError, request } from "@/lib/http-client"
import { sampleProject } from "../data"
import { addFloor, baseFloorId, canonicalProject } from "../floors"
import { projectKeys } from "../project-queries"
import type { Project } from "../types"
import { useStudioController } from "./useStudioController"

// project-api reads the mode once at import, so set it before any import.
vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "server"))
vi.mock("@/lib/http-client", async (original) => ({
  ...(await original<object>()),
  request: vi.fn(),
}))

const cleanups: (() => void)[] = []
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
  })
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.mocked(request).mockReset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function flush() {
  await act(async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve()
  })
}

async function setup() {
  const result: { current?: ReturnType<typeof useStudioController> } = {}
  function Harness() {
    Object.assign(result, { current: useStudioController() })
    return null
  }
  const container = document.createElement("div")
  const root = createRoot(container)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  cleanups.push(() => {
    act(() => root.unmount())
    client.clear()
  })
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>
    )
  )
  await flush()
  return Object.assign(() => result.current!, {
    client,
    unmount: () => act(() => root.unmount()),
  })
}

function twoFloors(): Project {
  const { project } = addFloor(
    { ...structuredClone(sampleProject), revision: 2 },
    { copyOutline: true, id: "floor-up" }
  )
  return canonicalProject(project)
}

const puts = () =>
  vi
    .mocked(request)
    .mock.calls.map(([config]) => config)
    .filter((config) => config.method === "PUT")

it("goes back to the saved floors when a conflict stops adding a floor", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT")
      throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
    return project
  })
  const app = await setup()
  await act(() => app().addFloor({ copyOutline: false }))
  await flush()
  expect(puts()[0].url).toBe(`/projects/${project.id}/floors`)
  expect(puts()[0].data).toMatchObject({ expectedRevision: 2 })
  expect(app().conflict).toBeTruthy()
  expect(app().floors).toHaveLength(1)

  await act(() => app().loadConflictLatest())
  await flush()
  expect(app().conflict?.latest?.revision).toBe(2)
  expect(app().conflict?.error).toBe("")
})

it("keeps saving the first floor after adding a floor fails", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.url?.endsWith("/floors"))
      throw new ApiError("연결이 끊겼어요.", 503, true)
    if (config.method === "PUT")
      return { ...project, ...(config.data as object), revision: 3 }
    return project
  })
  const app = await setup()
  await act(() => app().addFloor({ copyOutline: true }))
  await flush()
  expect(app().floors).toHaveLength(1)
  expect(app().activeFloorId).toBe(baseFloorId)

  await act(() => app().addFurniture("chair-shell"))
  await flush()
  const layout = puts().find((config) => config.url?.endsWith("/layout"))
  expect(layout?.data).toMatchObject({
    furniture: expect.arrayContaining(sampleProject.furniture),
  })
})

it("does not switch floors while an upper-floor save has failed", async () => {
  const stored = twoFloors()
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT")
      throw new ApiError("연결이 끊겼어요.", 503, true)
    return stored
  })
  const app = await setup()
  await act(() => app().selectFloor("floor-up"))
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  expect(puts().length).toBeGreaterThan(0)

  expect(await act(() => app().selectFloor(baseFloorId))).toBe(false)
  expect(app().activeFloorId).toBe("floor-up")
  expect(app().project.furniture).toHaveLength(1)
})

it("follows an upload on an upper floor without a false conflict", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout"] })
  const stored = twoFloors()
  const processing = {
    ...stored,
    revision: 3,
    floorPlan: {
      fileName: "plan.png",
      size: 4,
      status: "PROCESSING" as const,
      progress: 50,
      uploadedAt: "2026-11-21T00:00:00.000Z",
    },
  }
  let latest: Project = stored
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "POST") {
      latest = processing
      return processing
    }
    if (config.method === "PUT")
      return { ...latest, revision: (latest.revision ?? 0) + 1 }
    return latest === processing
      ? {
          ...processing,
          floorPlan: { ...processing.floorPlan, status: "READY" },
        }
      : latest
  })
  const app = await setup()
  await act(() => app().selectFloor("floor-up"))
  act(() =>
    app().uploadFloorPlan(new File(["plan"], "plan.png", { type: "image/png" }))
  )
  for (let i = 0; i < 4; i++) {
    await act(() => vi.advanceTimersByTimeAsync(600))
    await flush()
  }
  expect(app().conflict).toBeNull()
  expect(app().activeFloorId).toBe("floor-up")

  await act(() => app().addFurniture("chair-shell"))
  await flush()
  expect(puts().at(-1)?.url).toBe(`/projects/${stored.id}/floors`)
})

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

it("offers only the server version when the edited first floor is gone", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const { project: replaced } = addFloor(
    { ...project, revision: 5 },
    { copyOutline: false, id: "floor-up" }
  )
  const stored = canonicalProject(replaced)
  const renamed = {
    ...stored,
    floors: stored.floors!.map((floor, index) =>
      index === 0 ? { ...floor, id: "floor-new" } : floor
    ),
  }
  let conflict = false
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      conflict = true
      throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
    }
    return conflict ? renamed : project
  })
  const app = await setup()
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  expect(app().conflict?.floorMissing).toBe(true)
})

it("locks editing and undo until a new floor is saved", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const floors = deferred<Project>()
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.url?.endsWith("/floors")) return floors.promise
    if (config.method === "PUT")
      return { ...project, ...(config.data as object), revision: 3 }
    return project
  })
  const app = await setup()
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  let adding!: Promise<boolean>
  act(() => {
    adding = app().addFloor({ copyOutline: true })
  })
  await flush()
  expect(app().editingLocked).toBe(true)
  const locked = app().project.furniture
  act(() => app().undo())
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  expect(app().project.furniture).toBe(locked)

  const sent = puts().at(-1)!.data as Project
  floors.resolve({ ...project, ...sent, revision: 4 })
  await act(() => adding)
  await flush()
  expect(app().editingLocked).toBe(false)
  expect(
    puts().filter((config) => config.url?.endsWith("/layout"))
  ).toHaveLength(1)
})

it("caches the saved floors so reopening shows them", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  vi.mocked(request).mockImplementation(async (config) =>
    config.method === "PUT"
      ? { ...project, ...(config.data as object), revision: 3 }
      : project
  )
  const app = await setup()
  await act(() => app().addFloor({ copyOutline: false }))
  await flush()
  const cached = app.client.getQueryData<Project>(
    projectKeys.detail(project.id)
  )
  expect(cached?.revision).toBe(3)
  expect(cached?.floors).toHaveLength(2)
})

it("drops queued saves when the editor closes", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const first = deferred<Project>()
  vi.mocked(request).mockImplementation(async (config) =>
    config.method === "PUT" ? first.promise : project
  )
  const app = await setup()
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  expect(puts()).toHaveLength(1)
  app.unmount()
  await flush()
  first.resolve({ ...project, revision: 3 })
  await flush()
  expect(puts()).toHaveLength(1)
})

it("keeps drags and moves out of a pending floor save", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const floors = deferred<Project>()
  vi.mocked(request).mockImplementation(async (config) =>
    config.url?.endsWith("/floors") ? floors.promise : project
  )
  const app = await setup()
  const [item] = sampleProject.furniture
  let renaming!: Promise<boolean>
  act(() => {
    renaming = app().renameFloor(baseFloorId, "지상층")
  })
  await flush()
  act(() => {
    app().moveFurniture(item.id, item.x + 0.3, item.z)
    app().placeFurniture(item.id, { x: item.x + 0.3, z: item.z, rotation: 0 })
    app().commitPreview()
  })
  expect(app().project.furniture).toEqual(sampleProject.furniture)

  floors.resolve({ ...project, revision: 3 })
  await act(() => renaming)
  await flush()
  expect(app().canUndo).toBe(false)
})

it("caches the server version chosen in a conflict", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const latest = { ...project, revision: 7, name: "다른 탭" }
  let conflict = false
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      conflict = true
      throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
    }
    return conflict ? latest : project
  })
  vi.stubGlobal("confirm", () => true)
  const app = await setup()
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  act(() => app().discardConflictDraft())
  await flush()
  expect(
    app.client.getQueryData<Project>(projectKeys.detail(project.id))?.revision
  ).toBe(7)
})

it("runs one floor change at a time and keeps editing locked until both settle", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const floors = deferred<Project>()
  vi.mocked(request).mockImplementation(async (config) =>
    config.url?.endsWith("/floors") ? floors.promise : project
  )
  const app = await setup()
  let renaming!: Promise<boolean>
  act(() => {
    renaming = app().renameFloor(baseFloorId, "지상층")
  })
  await flush()
  expect(await act(() => app().setFloorHeight(baseFloorId, 3))).toBe(false)
  expect(app().editingLocked).toBe(true)
  floors.resolve({ ...project, revision: 3 })
  await act(() => renaming)
  await flush()
  expect(app().editingLocked).toBe(false)
  expect(
    puts().filter((config) => config.url?.endsWith("/floors"))
  ).toHaveLength(1)
})

async function upperFloorHistory() {
  const stored = twoFloors()
  let gate: Promise<void> | null = null
  let revision = 2
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method !== "PUT") return stored
    if (gate) await gate
    revision += 1
    return { ...stored, ...(config.data as object), revision }
  })
  const app = await setup()
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  await act(() => app().selectFloor("floor-up"))
  await act(() => app().addFurniture("chair-shell"))
  await flush()
  const hold = deferred<void>()
  gate = hold.promise
  act(() => app().undo())
  await flush()
  return { app, release: () => hold.resolve() }
}

it("confirms a structure draft made while a floor undo waits", async () => {
  const { app, release } = await upperFloorHistory()
  const confirm = vi.fn(() => false)
  vi.stubGlobal("confirm", confirm)
  act(() => app().undo())
  act(() => app().rememberRoomDraft(sampleProject.room!))
  release()
  await flush()
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(app().activeFloorId).toBe("floor-up")
})

it("does not let a repeated undo swallow an older step", async () => {
  const { app, release } = await upperFloorHistory()
  act(() => app().undo())
  act(() => app().undo())
  release()
  await flush()
  expect(app().activeFloorId).toBe(baseFloorId)
  expect(app().project.furniture).toHaveLength(
    sampleProject.furniture.length + 1
  )
  expect(app().canUndo).toBe(true)
})

it("never starts a save that was waiting for the network after the editor closes", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  vi.mocked(request).mockResolvedValue(project)
  const app = await setup()
  onlineManager.setOnline(false)
  try {
    await act(() => app().addFurniture("chair-shell"))
    await flush()
    app.unmount()
    await flush()
  } finally {
    onlineManager.setOnline(true)
  }
  // The app keeps its query client mounted, which resumes paused saves.
  await act(() => app.client.resumePausedMutations())
  await flush()
  expect(puts()).toHaveLength(0)
})

it("reapplies only the finish over a newer server structure", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const renamed = structuredClone(project.room!)
  renamed.rooms[0] = { ...renamed.rooms[0], name: "서재" }
  const latest = { ...project, room: renamed, revision: 3 }
  let conflict = true
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      if (conflict) {
        conflict = false
        throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
      }
      return { ...latest, ...(config.data as object), revision: 4 }
    }
    return conflict ? project : latest
  })
  const app = await setup()
  act(() => {
    app().setRoomFinish(null, "floor", "oak-plank")
  })
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  await act(() => app().reapplyConflictDraft())
  await flush()
  const sent = puts()
    .filter((config) => config.url?.endsWith("/room"))
    .at(-1)?.data as { room: Project["room"] }
  expect(sent.room?.rooms[0].name).toBe("서재")
  expect(
    sent.room?.rooms.every((room) => room.finish?.floor === "oak-plank")
  ).toBe(true)
})

it("retries a failed finish over a structure saved meanwhile", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  let revision = 2
  let finishFails = true
  const structure = deferred<void>()
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method !== "PUT") return project
    const data = config.data as { room: Project["room"] }
    const isFinish = data.room?.rooms[0].name !== "서재"
    if (isFinish && finishFails) {
      finishFails = false
      throw new ApiError("연결이 끊겼어요.", 503, false)
    }
    if (!isFinish) await structure.promise
    revision += 1
    return { ...project, ...data, revision }
  })
  const app = await setup()
  act(() => {
    app().setRoomFinish(null, "floor", "oak-plank")
  })
  await flush()
  const renamed = structuredClone(app().project.room!)
  renamed.rooms[0] = { ...renamed.rooms[0], name: "서재" }
  let saving!: Promise<boolean>
  act(() => {
    saving = app().applyRoom(renamed)
  })
  await flush()
  act(() => app().saveProject())
  await flush()
  structure.resolve()
  await act(() => saving)
  await flush()
  act(() => app().saveProject())
  await flush()
  const rooms = puts()
    .filter((config) => config.url?.endsWith("/room"))
    .map((config) => (config.data as { room: Project["room"] }).room!)
  expect(rooms.at(-1)?.rooms[0].name).toBe("서재")
  expect(
    rooms.at(-1)?.rooms.every((room) => room.finish?.floor === "oak-plank")
  ).toBe(true)
})

function withWall(project: Project, wall: string) {
  const room = structuredClone(project.room!)
  room.rooms = room.rooms.map((label) => ({ ...label, finish: { wall } }))
  return room
}

it("keeps a finish saved elsewhere through a second conflict", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const latest = {
    ...project,
    room: withWall(project, "sage-paint"),
    revision: 3,
  }
  let calls = 0
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      calls += 1
      if (calls <= 2)
        throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
      return { ...latest, ...(config.data as object), revision: 9 }
    }
    return calls === 0 ? project : { ...latest, revision: 2 + calls }
  })
  const app = await setup()
  act(() => {
    app().setRoomFinish(null, "floor", "oak-plank")
  })
  await flush()
  for (let round = 0; round < 2; round++) {
    await act(() => app().loadConflictLatest())
    await flush()
    await act(() => app().reapplyConflictDraft())
    await flush()
  }
  const sent = puts()
    .filter((config) => config.url?.endsWith("/room"))
    .at(-1)?.data as { room: Project["room"] }
  expect(sent.room?.rooms[0].finish).toEqual({
    floor: "oak-plank",
    wall: "sage-paint",
  })
})

it("stops before reapplying a structure draft and a finish over finishes saved elsewhere", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const latest = {
    ...project,
    room: withWall(project, "sage-paint"),
    revision: 3,
  }
  let conflict = true
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      if (conflict) {
        conflict = false
        throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
      }
      return { ...latest, ...(config.data as object), revision: 4 }
    }
    return conflict ? project : latest
  })
  const app = await setup()
  act(() => {
    app().setRoomFinish(null, "floor", "oak-plank")
  })
  await flush()
  const draft = structuredClone(app().project.room!)
  draft.rooms[0] = { ...draft.rooms[0], name: "서재" }
  act(() => app().rememberRoomDraft(draft))
  await act(() => app().loadConflictLatest())
  await flush()
  const before = puts().length
  await act(() => app().reapplyConflictDraft())
  await flush()
  expect(puts()).toHaveLength(before)
  expect(app().conflict?.error).toContain("최신 내용을 사용")
})

it("explains instead of throwing when the server room has no labels", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const latest = {
    ...project,
    room: { ...project.room!, rooms: null },
    revision: 3,
  } as unknown as Project
  let conflict = true
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      conflict = false
      throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
    }
    return conflict ? project : latest
  })
  const app = await setup()
  act(() => {
    app().setRoomFinish(null, "floor", "oak-plank")
  })
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  await act(() => app().reapplyConflictDraft())
  await flush()
  expect(app().conflict?.error).toContain("방 구성")
})

it("stops before reapplying a structure draft over finishes saved elsewhere", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const latest = {
    ...project,
    room: withWall(project, "sage-paint"),
    revision: 3,
  }
  let conflict = true
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      if (conflict) {
        conflict = false
        throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
      }
      return { ...latest, ...(config.data as object), revision: 4 }
    }
    return conflict ? project : latest
  })
  const app = await setup()
  const draft = structuredClone(app().project.room!)
  draft.rooms[0] = { ...draft.rooms[0], name: "서재" }
  await act(() => app().applyRoom(draft))
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  const before = puts().length
  await act(() => app().reapplyConflictDraft())
  await flush()
  expect(puts()).toHaveLength(before)
  expect(app().conflict?.error).toContain("최신 내용을 사용")
})

it("stops before reapplying a structure draft over a plan changed elsewhere", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const changed = structuredClone(project.room!)
  changed.rooms[1] = { ...changed.rooms[1], name: "드레스룸" }
  const latest = { ...project, room: changed, revision: 3 }
  let conflict = true
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      if (conflict) {
        conflict = false
        throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
      }
      return { ...latest, ...(config.data as object), revision: 4 }
    }
    return conflict ? project : latest
  })
  const app = await setup()
  const draft = structuredClone(app().project.room!)
  draft.rooms[0] = { ...draft.rooms[0], name: "서재" }
  await act(() => app().applyRoom(draft))
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  const before = puts().length
  await act(() => app().reapplyConflictDraft())
  await flush()
  expect(puts()).toHaveLength(before)
})

it("keeps the floor and a structure draft in place until a new floor is saved", async () => {
  const project = { ...structuredClone(sampleProject), revision: 2 }
  const floors = deferred<Project>()
  vi.mocked(request).mockImplementation(async (config) =>
    config.url?.endsWith("/floors") ? floors.promise : project
  )
  const app = await setup()
  const draft = structuredClone(app().project.room!)
  draft.rooms[0] = { ...draft.rooms[0], name: "서재" }
  act(() => app().rememberRoomDraft(draft))
  let adding!: Promise<boolean>
  act(() => {
    adding = app().addFloor({ copyOutline: false })
  })
  await flush()
  expect(app().activeFloorId).toBe(baseFloorId)
  floors.reject(new ApiError("연결이 끊겼어요.", 503, false))
  await act(() => adding)
  await flush()
  expect(app().activeFloorId).toBe(baseFloorId)
  vi.stubGlobal("confirm", () => false)
  expect(app().confirmLeave()).toBe(false)
})

it("stops before reapplying a blank floor's draft after its height changed elsewhere", async () => {
  const { project: added } = addFloor(
    { ...structuredClone(sampleProject), revision: 2 },
    { copyOutline: false, id: "floor-up" }
  )
  const stored = canonicalProject(added)
  const raised = {
    ...stored,
    revision: 3,
    floors: stored.floors!.map((floor) =>
      floor.id === "floor-up" ? { ...floor, height: 3.4 } : floor
    ),
  }
  let conflict = true
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "PUT") {
      if (conflict) {
        conflict = false
        throw new ApiError("프로젝트가 변경되었습니다.", 409, false)
      }
      return { ...raised, ...(config.data as object), revision: 4 }
    }
    return conflict ? stored : raised
  })
  const app = await setup()
  await act(() => app().selectFloor("floor-up"))
  await act(() => app().applyRoom(structuredClone(sampleProject.room!)))
  await flush()
  await act(() => app().loadConflictLatest())
  await flush()
  const before = puts().length
  await act(() => app().reapplyConflictDraft())
  await flush()
  expect(puts()).toHaveLength(before)
})
