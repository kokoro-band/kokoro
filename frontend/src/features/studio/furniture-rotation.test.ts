import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"
import fixture from "../../../../docs/contracts/fixtures/furniture-rotation.json"
import { request } from "@/lib/http-client"
import { sampleProject } from "./data"
import { constrainFurniturePose } from "./furniture-motion"
import { footprint, insideRoom, overlaps, wallBox } from "./placement-issues"
import { localProjectKey } from "./local-project-store"
import { parseStoredProject } from "./project-validation"
import type { Project } from "./types"

vi.mock("@/lib/http-client", async (original) => ({
  ...(await original<object>()),
  request: vi.fn(),
  UPLOAD_TIMEOUT_MS: 60_000,
}))
const values = new Map<string, string>()
beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  values.clear()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value)
    },
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

function project(rotation: number): Project {
  return parseStoredProject({
    ...structuredClone(sampleProject),
    dimensions: { width: 6, depth: 6, height: 2.4 },
    room: fixture.motion.room,
    furniture: [{ ...fixture.motion.item, rotation }],
  })
}

describe("fractional rotation persistence", () => {
  it.each(fixture.accepted)(
    "keeps %s degrees in local restore and server payload",
    async (rotation) => {
      vi.stubEnv("VITE_API_MODE", "local")
      const local = await import("./project-api")
      const source = project(rotation)
      await local.saveProject(source)
      const restored = local.readSavedProjectWithRecovery().project
      expect(restored.furniture[0].rotation).toBe(rotation)
      expect(
        parseStoredProject(JSON.parse(values.get(localProjectKey(source.id))!))
          .furniture[0].rotation
      ).toBe(rotation)

      vi.resetModules()
      vi.stubEnv("VITE_API_MODE", "server")
      vi.mocked(request).mockResolvedValue({ ...restored, revision: 1 })
      const server = await import("./project-api")
      await server.saveProject({ ...restored, revision: 0 })
      expect(request).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "PUT",
          data: { furniture: restored.furniture, expectedRevision: 0 },
        })
      )
      expect(restored.furniture[0].rotation).toBe(rotation)
    }
  )

  it("keeps the fractional angle produced by a real wall-limited turn", async () => {
    const source = project(0)
    const rotated = constrainFurniturePose(source, source.furniture[0], {
      rotation: fixture.motion.requestedRotation,
    })
    expect(rotated.rotation).toBe(fixture.motion.resultRotation)
    const box = footprint(rotated)!
    expect(insideRoom(source.room!.outline, box)).toBe(true)
    expect(
      source.room!.walls.some((wall) => overlaps(box, wallBox(wall)))
    ).toBe(false)
    vi.stubEnv("VITE_API_MODE", "local")
    const { saveProject, readSavedProjectWithRecovery } =
      await import("./project-api")
    await saveProject({ ...source, furniture: [rotated] })
    expect(readSavedProjectWithRecovery().project.furniture[0]).toEqual(rotated)
  })
})

describe.each(["local", "server"])("%s invalid rotation", (mode) => {
  it.each([...fixture.rejected, NaN, Infinity, -Infinity])(
    "rejects %s before writing",
    async (rotation) => {
      vi.stubEnv("VITE_API_MODE", mode)
      const { saveProject } = await import("./project-api")
      const source = project(0)
      const invalid = {
        ...source,
        furniture: [{ ...source.furniture[0], rotation }],
      } as unknown as Project
      await expect(saveProject(invalid)).rejects.toThrow()
      expect(request).not.toHaveBeenCalled()
      expect(values.size).toBe(0)
      expect(source.furniture[0].rotation).toBe(0)
    }
  )
})
