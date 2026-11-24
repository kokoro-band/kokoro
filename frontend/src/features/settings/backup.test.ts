import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  createFolder,
  createWorkspaceProject,
  listWorkspace,
  setProjectBookmarked,
} from "@/features/home/workspace-store"
import { sampleRoom } from "@/features/studio/sample-room"

import { readLocalProject } from "@/features/studio/local-project-store"
import { twoFloorProject } from "@/features/studio/floors.test-data"

import { createBackup, restoreBackup } from "./backup"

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

describe("backup", () => {
  it("round-trips projects as new copies without touching the originals", async () => {
    const folder = await createFolder("신혼집")
    const living = await createWorkspaceProject({
      name: "거실",
      room: sampleRoom,
      origin: { kind: "blank" },
      folderId: folder.id,
    })
    await setProjectBookmarked(living.id, true)
    await createWorkspaceProject({ name: "빈 집", origin: { kind: "blank" } })
    const before = values.get(`kokoro-project-v2:${living.id}`)

    const backup = createBackup()
    expect(backup.kind).toBe("kokoro-backup")
    expect(backup.projects.map((project) => project.name).sort()).toEqual([
      "거실",
      "빈 집",
    ])

    const result = await restoreBackup(JSON.stringify(backup))
    expect(result).toEqual({ restored: 2, skipped: 0 })

    const workspace = await listWorkspace()
    expect(workspace.projects).toHaveLength(4)
    expect(new Set(workspace.projects.map((project) => project.id)).size).toBe(
      4
    )
    expect(values.get(`kokoro-project-v2:${living.id}`)).toBe(before)

    const copies = workspace.projects.filter(
      (project) => project.id !== living.id && project.name === "거실"
    )
    expect(copies).toHaveLength(1)
    expect(copies[0].meta.bookmarked).toBe(true)
    expect(copies[0].meta.origin).toEqual({
      kind: "import",
      label: "백업 복원",
    })
    expect(copies[0].room?.rooms.length).toBe(sampleRoom.rooms.length)
    expect(copies[0].meta.folderId).toBe(folder.id)
    expect(workspace.folders).toHaveLength(1)
  })

  it("recreates folders that this browser does not have", async () => {
    const folder = await createFolder("본가")
    await createWorkspaceProject({
      name: "부엌",
      origin: { kind: "blank" },
      folderId: folder.id,
    })
    const backup = JSON.stringify(createBackup())
    values.clear()

    await restoreBackup(backup)
    const workspace = await listWorkspace()
    expect(workspace.folders.map((item) => item.name)).toEqual(["본가"])
    expect(workspace.projects[0].meta.folderId).toBe(workspace.folders[0].id)
  })

  it("skips invalid projects and keeps the valid ones", async () => {
    const project = await createWorkspaceProject({
      name: "남길 집",
      origin: { kind: "blank" },
    })
    const backup = createBackup()
    const broken = {
      ...backup,
      projects: [...backup.projects, { id: "x", name: 3 }],
    }

    const result = await restoreBackup(JSON.stringify(broken))
    expect(result).toEqual({ restored: 1, skipped: 1 })
    expect((await listWorkspace()).projects.map((item) => item.name)).toEqual([
      "남길 집",
      "남길 집",
    ])
    expect(project.id).toBeTruthy()
  })

  it("refuses files that are not Kokoro backups", async () => {
    await expect(restoreBackup("not json")).rejects.toThrow("백업 파일")
    await expect(
      restoreBackup(JSON.stringify({ kind: "other" }))
    ).rejects.toThrow("백업 파일")
    expect((await listWorkspace()).projects).toEqual([])
  })

  it("restores every floor of a project", async () => {
    const backup = {
      ...createBackup(),
      projects: [twoFloorProject()],
    }
    expect(await restoreBackup(JSON.stringify(backup))).toEqual({
      restored: 1,
      skipped: 0,
    })
    const [restored] = (await listWorkspace()).projects
    const floors = readLocalProject(restored.id).project?.floors
    expect(floors?.map((floor) => floor.id)).toEqual(["floor-1", "floor-up"])
    expect(floors?.[1].furniture?.[0].catalogId).toBe("chair-shell")
  })
})
