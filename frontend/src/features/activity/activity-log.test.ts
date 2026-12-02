import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  activityStorageKey,
  clearActivity,
  markAllActivityRead,
  maxActivityEntries,
  readActivity,
  recordActivity,
  subscribeActivity,
} from "./activity-log"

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

describe("activity log", () => {
  it("records entries newest first and counts them as unread", () => {
    recordActivity({
      kind: "create",
      projectId: "p-1",
      projectName: "거실",
      message: "만들었어요",
    })
    recordActivity({
      kind: "rename",
      projectId: "p-1",
      projectName: "안방",
      message: "바꿨어요",
    })

    const log = readActivity()
    expect(log.entries.map((entry) => entry.kind)).toEqual(["rename", "create"])
    expect(log.unread).toBe(2)
    expect(log.entries[0]).toMatchObject({
      projectId: "p-1",
      projectName: "안방",
      read: false,
    })
  })

  it("keeps only the newest entries", () => {
    for (let i = 0; i < maxActivityEntries + 5; i++)
      recordActivity({ kind: "create", message: `알림 ${i}` })

    const log = readActivity()
    expect(log.entries).toHaveLength(maxActivityEntries)
    expect(log.entries[0].message).toBe(`알림 ${maxActivityEntries + 4}`)
    expect(log.entries.at(-1)?.message).toBe("알림 5")
  })

  it("marks everything read and notifies subscribers", () => {
    const listener = vi.fn()
    const stop = subscribeActivity(listener)
    recordActivity({ kind: "trash", message: "옮겼어요" })
    markAllActivityRead()
    stop()
    recordActivity({ kind: "restore", message: "복구했어요" })

    expect(listener).toHaveBeenCalledTimes(2)
    expect(readActivity().unread).toBe(1)
  })

  it("ignores a broken or foreign log and starts empty", () => {
    values.set(activityStorageKey, "{nope")
    expect(readActivity()).toEqual({ entries: [], unread: 0 })
    values.set(
      activityStorageKey,
      JSON.stringify({ version: 1, entries: [{ kind: 3 }] })
    )
    expect(readActivity().entries).toEqual([])
  })

  it("never throws when storage refuses the write", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError")
      },
      removeItem: () => {},
    })
    expect(() => recordActivity({ kind: "create", message: "x" })).not.toThrow()
    expect(() => markAllActivityRead()).not.toThrow()
    expect(() => clearActivity()).not.toThrow()
  })
})
