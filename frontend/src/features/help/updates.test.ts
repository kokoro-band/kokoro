import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { updates } from "./updates"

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

describe("release notes", () => {
  it("lists entries newest first with unique ids and known tags", () => {
    const dates = updates.map((entry) => entry.date)
    expect([...dates].sort().reverse()).toEqual(dates)
    expect(new Set(updates.map((entry) => entry.id)).size).toBe(updates.length)
    for (const entry of updates) {
      expect(entry.items.length).toBeGreaterThan(0)
      for (const tag of entry.tags)
        expect(["새 기능", "개선", "수정"]).toContain(tag)
    }
  })
})
