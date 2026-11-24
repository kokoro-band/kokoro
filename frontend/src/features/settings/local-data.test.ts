import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  createWorkspaceProject,
  listWorkspace,
} from "@/features/home/workspace-store"

import { localDataUsage, wipeLocalData } from "./local-data"

const values = new Map<string, string>()
beforeEach(() => {
  values.clear()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe("local data", () => {
  it("counts listed projects and the bytes Kokoro keys use", async () => {
    expect(localDataUsage()).toEqual({ projects: 0, bytes: 0 })
    await createWorkspaceProject({ name: "거실", origin: { kind: "blank" } })
    await createWorkspaceProject({ name: "안방", origin: { kind: "blank" } })
    values.set("someone-else", "x".repeat(10_000))

    const usage = localDataUsage()
    expect(usage.projects).toBe(2)
    const expected = [...values]
      .filter(([key]) => key.startsWith("kokoro-"))
      .reduce((sum, [key, value]) => sum + (key.length + value.length) * 2, 0)
    expect(usage.bytes).toBe(expected)
  })

  it("removes only Kokoro data", async () => {
    await createWorkspaceProject({ name: "거실", origin: { kind: "blank" } })
    values.set("kokoro-settings-v1", "{}")
    values.set("someone-else", "keep")

    await wipeLocalData()
    expect([...values.keys()]).toEqual(["someone-else"])
    expect((await listWorkspace()).projects).toEqual([])
  })

  it("waits until the render images are deleted, even without a database list", async () => {
    const requests: { name: string; request: Partial<IDBOpenDBRequest> }[] = []
    vi.stubGlobal("indexedDB", {
      deleteDatabase: (name: string) => {
        const request: Partial<IDBOpenDBRequest> = {}
        requests.push({ name, request })
        return request
      },
    })
    let done = false
    const wiping = wipeLocalData().then(() => (done = true))
    await Promise.resolve()
    expect(requests.map((item) => item.name)).toEqual(["kokoro-renders"])
    expect(done).toBe(false)
    requests[0].request.onsuccess?.call(
      requests[0].request as IDBOpenDBRequest,
      new Event("success")
    )
    await wiping
    expect(done).toBe(true)
  })

  it("reports render images that another tab keeps open", async () => {
    vi.stubGlobal("indexedDB", {
      deleteDatabase: () => {
        const request: Partial<IDBOpenDBRequest> = {}
        queueMicrotask(() =>
          request.onblocked?.call(
            request as IDBOpenDBRequest,
            new Event("blocked") as IDBVersionChangeEvent
          )
        )
        return request
      },
    })
    await expect(wipeLocalData()).rejects.toThrow("다른 탭")
  })
})
