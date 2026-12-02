import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { request } from "@/lib/http-client"

import { sampleProject } from "./data"
import { addFloor, canonicalProject, switchFloor } from "./floors"
import type { Furniture, Project } from "./types"

vi.mock("@/lib/http-client", async (original) => ({
  ...(await original<object>()),
  request: vi.fn(),
  UPLOAD_TIMEOUT_MS: 60_000,
}))

const lamp: Furniture = {
  id: "upstairs-lamp",
  catalogId: sampleProject.furniture[0].catalogId,
  name: "위층 가구",
  category: sampleProject.furniture[0].category,
  x: 1,
  z: 1,
  rotation: 0,
  color: "#FFFFFF",
}

function multiFloor(revision?: number) {
  const { project, floorId } = addFloor(
    { ...structuredClone(sampleProject), id: "two-floors", revision },
    { copyOutline: true }
  )
  return { project: canonicalProject(project), upper: floorId }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.resetModules()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("floors in local saves", () => {
  beforeEach(() => {
    vi.stubEnv("VITE_API_MODE", "local")
    const storage = new Map<string, string>()
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    })
  })

  it("round-trips an old one-floor save without adding floors", async () => {
    const { saveProject, readSavedProject } = await import("./project-api")
    const legacy = { ...structuredClone(sampleProject), id: "legacy-save" }
    await saveProject(legacy)
    const read = readSavedProject("legacy-save")
    expect("floors" in read).toBe(false)
    expect(read.furniture).toEqual(legacy.furniture)
    expect(read.room).toEqual(legacy.room)
  })

  it("stores every floor and answers on the floor that was saved", async () => {
    const { saveProject, readSavedProject } = await import("./project-api")
    const { project, upper } = multiFloor()
    const onUpper = { ...switchFloor(project, upper), furniture: [lamp] }
    const saved = await saveProject(onUpper)
    expect(saved.activeFloorId).toBe(upper)
    expect(saved.furniture).toEqual([lamp])

    const read = readSavedProject("two-floors")
    expect(read.activeFloorId).toBeUndefined()
    expect(read.furniture).toEqual(sampleProject.furniture)
    expect(read.floors?.map((floor) => floor.furniture)).toEqual([
      undefined,
      [lamp],
    ])
    expect(read.floors?.[1].room?.outline).toEqual(sampleProject.room!.outline)
  })

  it("rejects stored floors that break the floor rules", async () => {
    const { parseStoredProject } = await import("./project-validation")
    const { project } = multiFloor()
    const broken = structuredClone(project)
    broken.floors![1].id = broken.floors![0].id
    expect(() => parseStoredProject(broken)).toThrow()
    const withBaseData = structuredClone(project)
    withBaseData.floors![0].furniture = []
    expect(() => parseStoredProject(withBaseData)).toThrow()
  })
})

describe("floors on the server", () => {
  beforeEach(() => vi.stubEnv("VITE_API_MODE", "server"))

  it("keeps the old endpoints for the first floor", async () => {
    const { saveProject } = await import("./project-api")
    const { project } = multiFloor(3)
    vi.mocked(request).mockResolvedValue({ ...project, revision: 4 })
    await saveProject(project)
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ url: "/projects/two-floors/layout" })
    )
  })

  it("writes all floors in one revision when an upper floor changes", async () => {
    const { saveProject, saveRoom } = await import("./project-api")
    const { project, upper } = multiFloor(3)
    const onUpper = { ...switchFloor(project, upper), furniture: [lamp] }
    const stored = canonicalProject(onUpper)
    vi.mocked(request).mockResolvedValue({ ...stored, revision: 4 })

    const saved = await saveProject(onUpper)
    expect(request).toHaveBeenCalledWith({
      url: "/projects/two-floors/floors",
      method: "PUT",
      data: {
        room: stored.room,
        furniture: stored.furniture,
        floors: stored.floors,
        expectedRevision: 3,
      },
    })
    expect(saved.revision).toBe(4)
    expect(saved.activeFloorId).toBe(upper)
    expect(saved.furniture).toEqual([lamp])

    vi.mocked(request).mockClear()
    await saveRoom(onUpper, sampleProject.room!)
    const body = vi.mocked(request).mock.calls[0][0].data as Project
    expect(vi.mocked(request).mock.calls[0][0].url).toBe(
      "/projects/two-floors/floors"
    )
    expect(body.floors?.[1].room).toEqual(sampleProject.room)
    expect(body.room).toEqual(stored.room)
  })

  it("sends the selected floor with AI commands on an upper floor", async () => {
    const { sendCommand } = await import("./project-api")
    const { project, upper } = multiFloor(3)
    vi.mocked(request).mockResolvedValue({
      reply: "",
      project: { ...project, revision: 4 },
    })
    const response = await sendCommand(switchFloor(project, upper), "소파 추가")
    expect(vi.mocked(request).mock.calls[0][0].data).toMatchObject({
      floorId: upper,
    })
    expect(response.project.activeFloorId).toBe(upper)

    vi.mocked(request).mockClear()
    await sendCommand(project, "소파 추가")
    expect(vi.mocked(request).mock.calls[0][0].data).not.toHaveProperty(
      "floorId"
    )
  })
})
