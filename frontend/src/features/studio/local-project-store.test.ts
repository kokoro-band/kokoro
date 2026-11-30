// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from "vite-plus/test"
import { sampleProject } from "./data"
import { switchFloor } from "./floors"
import {
  activateLocalProject,
  deleteLocalProject,
  getLocalProject,
  listLocalProjects,
  readSavedProjectWithRecovery,
  saveLocalProject,
} from "./local-project-store"

const activeKey = "kokoro-remodel-project-v1"
const betaActive = "kokoro-active-local-project-v1"
const a = {
  ...structuredClone(sampleProject),
  id: "house-a",
  name: "거실 원본",
  floorMetadata: { units: "m" },
  furniture: sampleProject.furniture.map((item) => ({
    ...item,
    floorAttachment: { level: "floor-a" },
  })),
  room: {
    ...structuredClone(sampleProject.room!),
    rooms: sampleProject.room!.rooms.map((room) => ({
      ...room,
      ambientProfile: "sunset",
    })),
  },
  floors: [
    { id: "floor-a", name: "1층", height: 2.4, elevation: 0 },
    {
      id: "floor-b",
      name: "2층",
      height: 2.4,
      elevation: 2.4,
      room: sampleProject.room,
      furniture: [],
    },
  ],
}
const b = { ...structuredClone(a), id: "house-b", name: "거실 사본" }
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
})

it("archives an upper-floor edit without replacing the downstairs plan or other floor metadata", async () => {
  const imported = {
    ...a,
    floors: a.floors.map((floor) => ({
      ...floor,
      ceilingProfile: { finish: "lime" },
    })),
  }
  await saveLocalProject(imported)
  const upper = switchFloor(getLocalProject(a.id), "floor-b")
  const upstairsChair = { ...a.furniture[0], id: "upstairs-only" }
  const viewed = await saveLocalProject({
    ...upper,
    furniture: [upstairsChair],
  })
  expect(viewed.activeFloorId).toBe("floor-b")
  expect(viewed.furniture).toEqual([upstairsChair])
  const stored = getLocalProject(a.id)
  expect(stored.activeFloorId).toBeUndefined()
  expect(stored.furniture).toEqual(a.furniture)
  expect(stored.floors?.[1]).toMatchObject({
    furniture: [upstairsChair],
    ceilingProfile: { finish: "lime" },
  })
})

it("keeps the legacy house and its floor metadata independently editable across tabs", async () => {
  localStorage.setItem(activeKey, JSON.stringify(a))
  await activateLocalProject(b, a)
  await saveLocalProject({ ...a, name: "다른 탭의 원본" })
  expect(readSavedProjectWithRecovery().project).toEqual(b)
  expect(getLocalProject(a.id)).toEqual({ ...a, name: "다른 탭의 원본" })
  expect(
    listLocalProjects()
      .map((p) => p.id)
      .sort()
  ).toEqual([a.id, b.id])
  await activateLocalProject(a, b, { existing: true })
  expect(readSavedProjectWithRecovery().project).toEqual({
    ...a,
    name: "다른 탭의 원본",
  })
  await deleteLocalProject(b.id, a)
  await expect(saveLocalProject(b)).rejects.toThrow("삭제")
  expect(listLocalProjects().map((p) => p.id)).toEqual([a.id])
})

it("keeps the active home if the final write in a switch exceeds quota", async () => {
  const raw = JSON.stringify(a)
  localStorage.setItem(activeKey, raw)
  const original = localStorage
  vi.stubGlobal("localStorage", {
    get length() {
      return original.length
    },
    key: (i: number) => original.key(i),
    getItem: (key: string) => original.getItem(key),
    clear: () => original.clear(),
    setItem: (key: string, value: string) => {
      if (key === activeKey)
        throw new DOMException("full", "QuotaExceededError")
      original.setItem(key, value)
    },
  })
  await expect(activateLocalProject(b, a)).rejects.toThrow("저장 공간")
  expect(localStorage.getItem(activeKey)).toBe(raw)
  expect(listLocalProjects().map((p) => p.id)).toEqual([a.id])
})

it("reopens the last home from the previous workspace and keeps trashed homes out of the library", () => {
  localStorage.setItem(betaActive, a.id)
  localStorage.setItem("kokoro-project-v2:" + a.id, JSON.stringify(a))
  localStorage.setItem("kokoro-project-v2:" + b.id, JSON.stringify(b))
  localStorage.setItem(
    "kokoro-workspace-v1",
    JSON.stringify({
      version: 1,
      projects: [{ id: a.id }, { id: b.id, trashedAt: "2026-11-29T00:12:00Z" }],
    })
  )
  expect(readSavedProjectWithRecovery().project).toEqual(a)
  expect(listLocalProjects().map((p) => p.id)).toEqual([a.id])
  expect(() => getLocalProject(b.id)).toThrow("찾을 수")
})

it("deleting the last saved example leaves an editable fresh preview and never revives a deleted house", async () => {
  const old = structuredClone(sampleProject)
  await saveLocalProject(old)
  const next = await deleteLocalProject(old.id, old)
  expect(listLocalProjects()).toEqual([])
  expect(next?.id).not.toBe(old.id)
  await expect(saveLocalProject(old)).rejects.toThrow("삭제")
  const restored = readSavedProjectWithRecovery().project
  expect(restored.id).not.toBe(old.id)
  await saveLocalProject({ ...restored, name: "새로운 시작" })
  expect(listLocalProjects().map((p) => p.name)).toEqual(["새로운 시작"])
})

it("does not persist an older navigation that was cancelled while waiting for another tab", async () => {
  localStorage.setItem(activeKey, JSON.stringify(a))
  localStorage.setItem("kokoro-project-v2:" + b.id, JSON.stringify(b))
  let apply: (() => void) | undefined
  vi.stubGlobal("navigator", {
    locks: {
      request: (_name: string, operation: () => unknown) =>
        new Promise((resolve, reject) => {
          apply = () => {
            try {
              resolve(operation())
            } catch (error) {
              reject(error)
            }
          }
        }),
    },
  })
  let current = true
  const opening = activateLocalProject(b, a, { isCurrent: () => current })
  current = false
  apply!()
  await expect(opening).rejects.toThrow("다른 프로젝트")
  expect(readSavedProjectWithRecovery().project).toEqual(a)
})
