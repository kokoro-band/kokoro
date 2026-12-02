import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { sampleProject } from "./data"
import {
  legacyProjectKey,
  localProjectKey,
  readLocalProject,
  readWorkspaceIndex,
  removeLocalProject,
  writeLocalProject,
  writeWorkspaceIndex,
} from "./local-project-store"
import type { Project } from "./types"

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

function project(id: string, name = "우리 집"): Project {
  return { ...structuredClone(sampleProject), id, name }
}

describe("local project store", () => {
  it("keeps each project under its own key so opening another one never overwrites it", () => {
    writeLocalProject(project("a", "첫 집"))
    writeLocalProject(project("b", "둘째 집"))

    expect(readLocalProject("a").project?.name).toBe("첫 집")
    expect(readLocalProject("b").project?.name).toBe("둘째 집")
    expect(values.has(localProjectKey("a"))).toBe(true)
    expect(readWorkspaceIndex().projects.map((meta) => meta.id)).toEqual([
      "a",
      "b",
    ])
  })

  it("lists the single-project demo save as a workspace project without erasing it", () => {
    values.set(legacyProjectKey, JSON.stringify(project("legacy", "예전 작업")))

    const index = readWorkspaceIndex()

    expect(index.projects).toEqual([
      expect.objectContaining({
        id: "legacy",
        origin: { kind: "legacy" },
        trashedAt: null,
        bookmarked: false,
      }),
    ])
    expect(readLocalProject("legacy").project?.name).toBe("예전 작업")
    expect(values.has(legacyProjectKey)).toBe(true)
  })

  it("prefers the newer per-project copy after the legacy project is saved again", () => {
    values.set(legacyProjectKey, JSON.stringify(project("legacy", "예전 작업")))
    writeLocalProject(project("legacy", "이름 바꾼 작업"))

    expect(readLocalProject("legacy").project?.name).toBe("이름 바꾼 작업")
    expect(readWorkspaceIndex().projects).toHaveLength(1)
  })

  it("reports a missing project instead of opening the example in its place", () => {
    expect(readLocalProject("nope")).toEqual({
      project: null,
      recovery: "missing",
    })
  })

  it("reports corrupt saved data and keeps the original text", () => {
    values.set(localProjectKey("broken"), "{not json")
    writeWorkspaceIndex({
      version: 1,
      projects: [
        {
          id: "broken",
          createdAt: "2026-01-01T00:00:00.000Z",
          openedAt: null,
          bookmarked: false,
          folderId: null,
          trashedAt: null,
          origin: { kind: "blank" },
        },
      ],
      folders: [],
    })

    expect(readLocalProject("broken")).toEqual({
      project: null,
      recovery: "corrupt",
    })
    expect(values.get(localProjectKey("broken"))).toBe("{not json")
  })

  it("starts from an empty index when the stored index is unreadable", () => {
    values.set("kokoro-workspace-v1", "[1,2")
    expect(readWorkspaceIndex()).toEqual({
      version: 1,
      projects: [],
      folders: [],
    })
  })

  it("drops index entries with invalid ids or shapes instead of trusting them", () => {
    values.set(
      "kokoro-workspace-v1",
      JSON.stringify({
        version: 1,
        projects: [
          { id: "__proto__", createdAt: "x" },
          {
            id: "ok",
            createdAt: "2026-01-01T00:00:00.000Z",
            openedAt: null,
            bookmarked: true,
            folderId: "f1",
            trashedAt: null,
            origin: { kind: "blank" },
          },
        ],
        folders: [
          { id: "f1", name: "거실 아이디어", createdAt: "2026-01-01" },
          { id: 3 },
        ],
      })
    )

    const index = readWorkspaceIndex()
    expect(index.projects.map((meta) => meta.id)).toEqual(["ok"])
    expect(index.folders.map((folder) => folder.id)).toEqual(["f1"])
  })

  it("removes a project body and its index entry together", () => {
    writeLocalProject(project("a"))
    removeLocalProject("a")

    expect(values.has(localProjectKey("a"))).toBe(false)
    expect(readWorkspaceIndex().projects).toEqual([])
  })

  it("does not resurrect a deleted legacy project from the old key", () => {
    values.set(legacyProjectKey, JSON.stringify(project("legacy")))
    removeLocalProject("legacy")

    expect(readWorkspaceIndex().projects).toEqual([])
    expect(readLocalProject("legacy").recovery).toBe("missing")
  })
})
