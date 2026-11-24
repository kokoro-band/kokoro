import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test"
import { request } from "@/lib/http-client"
import { sampleProject } from "@/features/studio/data"
import { twoFloorProject } from "@/features/studio/floors.test-data"
import {
  createWorkspaceProject,
  deleteProjectPermanently,
  restoreProject,
  trashProject,
} from "./workspace-store"

// project-api reads the mode once at import, so set it before any import.
vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "server"))
vi.mock("@/lib/http-client", async (original) => ({
  ...(await original<object>()),
  request: vi.fn(),
}))

vi.mock("@/features/render/render-store", () => ({
  renderStore: { deleteRendersForProject: async () => {} },
}))

function lockManager() {
  const tails = new Map<string, Promise<unknown>>()
  return {
    request<T>(name: string, run: () => Promise<T>) {
      const result = (tails.get(name) ?? Promise.resolve()).then(run)
      tails.set(
        name,
        result.catch(() => undefined)
      )
      return result
    },
  }
}

const values = new Map<string, string>()
beforeEach(() => {
  values.clear()
  vi.stubGlobal("navigator", { locks: lockManager() })
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => {
  vi.mocked(request).mockReset()
  vi.unstubAllGlobals()
})

const created = {
  ...structuredClone(sampleProject),
  id: "00000000-0000-4000-8000-000000000001",
  revision: 0,
}

it("creates a filled server project with every floor in one request", async () => {
  vi.mocked(request).mockResolvedValue(created)
  const source = twoFloorProject()
  await createWorkspaceProject({
    name: "두 층 집",
    room: source.room,
    furniture: source.furniture,
    floors: source.floors,
    origin: { kind: "blank" },
  })
  const calls = vi.mocked(request).mock.calls.map(([config]) => config)
  expect(calls.map((config) => `${config.method} ${config.url}`)).toEqual([
    "POST /projects",
  ])
  expect(calls[0].data).toMatchObject({
    name: "두 층 집",
    room: source.room,
    furniture: expect.any(Array),
    floors: [{ id: "floor-1" }, { id: "floor-up" }],
  })
})

it("still opens the created project when this browser cannot store its label", async () => {
  vi.mocked(request).mockResolvedValue(created)
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {
      throw new DOMException("full", "QuotaExceededError")
    },
    removeItem: () => undefined,
  })
  const summary = await createWorkspaceProject({
    name: "템플릿 집",
    room: sampleProject.room,
    furniture: sampleProject.furniture,
    origin: { kind: "blank" },
  })
  expect(summary.id).toBe(created.id)
})

it("does not report a restore while the project's deletion is under way", async () => {
  let release!: () => void
  const pending = new Promise<void>((resolve) => (release = resolve))
  vi.mocked(request).mockImplementation(async (config) => {
    if (config.method === "DELETE") await pending
    return created
  })
  await trashProject(created.id)
  const deleting = deleteProjectPermanently(created.id)
  const restoring = restoreProject(created.id)
  release()
  await deleting
  await expect(restoring).rejects.toThrow()
})
