import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { QueryClient } from "@tanstack/react-query"
import { sampleProject } from "@/features/studio/data"
import {
  executeProjectMutation,
  saveProjectMutationOptions,
} from "@/features/studio/project-queries"
import { WriteCancelledError } from "@/features/studio/project-write-queue"
import { twoFloorProject } from "@/features/studio/floors.test-data"
import {
  forgetLocalProjects,
  readLocalProject,
} from "@/features/studio/local-project-store"
import { makeFurniture, saveProject } from "@/features/studio/project-api"
import {
  legacyProjectKey,
  localProjectKey,
} from "@/features/studio/local-project-store"
import { buildRoomModel } from "@/features/studio/room-builder"
import {
  createFolder,
  createWorkspaceProject,
  deleteFolder,
  deleteProjectPermanently,
  duplicateProject,
  emptyTrash,
  importProjectFile,
  readWorkspaceProject,
  listWorkspace,
  markProjectOpened,
  moveProjectToFolder,
  projectStats,
  renameFolder,
  renameProject,
  restoreProject,
  setProjectBookmarked,
  sortProjects,
  trashProject,
} from "./workspace-store"

const renders = vi.hoisted(() => ({
  deleted: [] as string[],
  wait: null as Promise<void> | null,
}))
vi.mock("@/features/render/render-store", () => ({
  renderStore: {
    deleteRendersForProject: async (projectId: string) => {
      renders.deleted.push(projectId)
      if (renders.wait) await renders.wait
    },
  },
}))

// Web Locks stand-in: one holder per name, like across browser tabs.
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
  forgetLocalProjects()
  vi.stubGlobal("navigator", { locks: lockManager() })
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const room = buildRoomModel({
  rooms: [
    { id: "living", name: "거실", x: 0, z: 0, width: 5, depth: 4 },
    { id: "bed", name: "침실", x: 5, z: 0, width: 3, depth: 4 },
  ],
  wallHeight: 2.4,
})

describe("workspace store (local demo)", () => {
  it("creates separate projects that all appear in the list with stats", async () => {
    const blank = await createWorkspaceProject({
      name: "빈 집",
      origin: { kind: "blank" },
    })
    const furnished = await createWorkspaceProject({
      name: "꾸민 집",
      room,
      furniture: [makeFurniture("sofa-cloud", 2, 2)],
      origin: { kind: "template", templateId: "t-1", label: "미니멀 거실" },
    })

    const { projects } = await listWorkspace()
    expect(projects.map((item) => item.name).sort()).toEqual([
      "꾸민 집",
      "빈 집",
    ])
    const stats = projects.find((item) => item.id === furnished.id)!.stats
    expect(stats.roomCount).toBe(2)
    expect(stats.furnitureCount).toBe(1)
    expect(stats.areaSquareMeters).toBeCloseTo(32, 0)
    expect(stats.areaPyeong).toBeCloseTo(32 / 3.3058, 0)
    expect(stats.estimatedCost).toBe(890000)
    expect(projects.find((item) => item.id === blank.id)!.stats).toEqual({
      areaSquareMeters: null,
      areaPyeong: null,
      roomCount: 0,
      furnitureCount: 0,
      estimatedCost: 0,
      floorCount: 1,
    })
    expect(furnished.meta.origin).toEqual({
      kind: "template",
      templateId: "t-1",
      label: "미니멀 거실",
    })
  })

  it("rejects an invalid name before writing anything", async () => {
    await expect(
      createWorkspaceProject({ name: "   ", origin: { kind: "blank" } })
    ).rejects.toThrow()
    expect(values.size).toBe(0)
  })

  it("renames, bookmarks and records when a project was last opened", async () => {
    vi.useFakeTimers({ now: new Date("2026-11-18T10:00:00Z") })
    const created = await createWorkspaceProject({
      name: "거실",
      origin: { kind: "blank" },
    })
    await renameProject(created.id, "  우리 거실  ")
    await setProjectBookmarked(created.id, true)
    vi.setSystemTime(new Date("2026-11-18T11:00:00Z"))
    await markProjectOpened(created.id)

    const [listed] = (await listWorkspace()).projects
    expect(listed.name).toBe("우리 거실")
    expect(listed.meta.bookmarked).toBe(true)
    expect(listed.meta.openedAt).toBe("2026-11-18T11:00:00.000Z")
    await expect(renameProject(created.id, "")).rejects.toThrow()
  })

  it("duplicates structure and furniture with fresh ids and a copy name", async () => {
    const created = await createWorkspaceProject({
      name: "원본",
      room,
      furniture: [makeFurniture("table-oak", 2, 2)],
      origin: { kind: "blank" },
    })
    await setProjectBookmarked(created.id, true)
    const copy = await duplicateProject(created.id)

    expect(copy.id).not.toBe(created.id)
    expect(copy.name).toBe("원본 사본")
    expect(copy.room).toEqual(room)
    expect(copy.furniture[0].id).not.toBe(created.furniture[0].id)
    expect(copy.meta.bookmarked).toBe(false)
    expect(copy.meta.origin).toEqual({ kind: "duplicate", label: "원본" })
  })

  it("moves projects to trash, restores them, and deletes them only on request", async () => {
    const created = await createWorkspaceProject({
      name: "지울 집",
      origin: { kind: "blank" },
    })
    await trashProject(created.id)
    expect((await listWorkspace()).projects[0].meta.trashedAt).not.toBeNull()
    expect(values.has(localProjectKey(created.id))).toBe(true)

    await restoreProject(created.id)
    expect((await listWorkspace()).projects[0].meta.trashedAt).toBeNull()

    await trashProject(created.id)
    await deleteProjectPermanently(created.id)
    expect((await listWorkspace()).projects).toEqual([])
    expect(values.has(localProjectKey(created.id))).toBe(false)
    expect(renders.deleted).toContain(created.id)
  })

  it("empties only trashed projects", async () => {
    const keep = await createWorkspaceProject({
      name: "남길 집",
      origin: { kind: "blank" },
    })
    const drop = await createWorkspaceProject({
      name: "버릴 집",
      origin: { kind: "blank" },
    })
    await trashProject(drop.id)
    await emptyTrash([drop.id])
    expect((await listWorkspace()).projects.map((item) => item.id)).toEqual([
      keep.id,
    ])
  })

  it("empties only the projects that were in the trash when asked", async () => {
    const first = await createWorkspaceProject({
      name: "먼저",
      origin: { kind: "blank" },
    })
    const later = await createWorkspaceProject({
      name: "나중",
      origin: { kind: "blank" },
    })
    await trashProject(first.id)
    const confirmed = [first.id]
    await trashProject(later.id)
    expect(await emptyTrash(confirmed)).toEqual({ deleted: 1, failed: 0 })
    const ids = (await listWorkspace()).projects.map((project) => project.id)
    expect(ids).toEqual([later.id])
  })

  it("does not bring back a project deleted while another tab still edits it", async () => {
    const created = await createWorkspaceProject({
      name: "지울 집",
      origin: { kind: "blank" },
    })
    const open = await readWorkspaceProject(created.id)
    await trashProject(created.id)
    await deleteProjectPermanently(created.id)
    for (let i = 0; i < 3; i++) {
      const other = await createWorkspaceProject({
        name: `다른 집 ${i}`,
        origin: { kind: "blank" },
      })
      await trashProject(other.id)
      await deleteProjectPermanently(other.id)
    }
    values.clear()
    await expect(saveProject({ ...open, furniture: [] })).rejects.toThrow(
      "삭제"
    )
    expect((await listWorkspace()).projects).toEqual([])
  })

  it("does not delete a project restored from the trash in the meantime", async () => {
    const first = await createWorkspaceProject({
      name: "먼저",
      origin: { kind: "blank" },
    })
    const second = await createWorkspaceProject({
      name: "나중",
      origin: { kind: "blank" },
    })
    await trashProject(first.id)
    await trashProject(second.id)
    let release!: () => void
    renders.wait = new Promise<void>((resolve) => (release = resolve))
    const emptying = emptyTrash([first.id, second.id])
    await Promise.resolve()
    await restoreProject(second.id)
    release()
    expect(await emptying).toEqual({ deleted: 1, failed: 0 })
    renders.wait = null
    expect((await listWorkspace()).projects.map((item) => item.id)).toEqual([
      second.id,
    ])
    await expect(deleteProjectPermanently(second.id)).rejects.toThrow()
  })

  it("deletes a trashed project even when storage is full", async () => {
    const created = await createWorkspaceProject({
      name: "꽉 찬 집",
      origin: { kind: "blank" },
    })
    await trashProject(created.id)
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (!values.has(key) || value.length > (values.get(key)?.length ?? 0))
          throw new DOMException("full", "QuotaExceededError")
        values.set(key, value)
      },
      removeItem: (key: string) => values.delete(key),
    })
    await deleteProjectPermanently(created.id)
    expect(values.has(localProjectKey(created.id))).toBe(false)
  })

  it("does not bring back a deleted pre-workspace save from an open editor", async () => {
    values.set(
      legacyProjectKey,
      JSON.stringify({ ...structuredClone(sampleProject), id: "legacy-home" })
    )
    await listWorkspace()
    const open = readLocalProject("legacy-home").project!
    await trashProject("legacy-home")
    await deleteProjectPermanently("legacy-home")
    await expect(saveProject({ ...open, furniture: [] })).rejects.toThrow(
      "삭제"
    )
  })

  it("does not let a rename recreate a project deleted meanwhile", async () => {
    const created = await createWorkspaceProject({
      name: "이름 바꿀 집",
      origin: { kind: "blank" },
    })
    await trashProject(created.id)
    let release!: () => void
    renders.wait = new Promise<void>((resolve) => (release = resolve))
    const renaming = renameProject(created.id, "새 이름")
    const deleting = deleteProjectPermanently(created.id)
    release()
    await Promise.allSettled([renaming, deleting])
    renders.wait = null
    expect(values.has(localProjectKey(created.id))).toBe(false)
    expect((await listWorkspace()).projects).toEqual([])
  })

  it("counts projects that could not be deleted when emptying the trash", async () => {
    const created = await createWorkspaceProject({
      name: "안 지워질 집",
      origin: { kind: "blank" },
    })
    await trashProject(created.id)
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: () => {
        throw new DOMException("denied", "SecurityError")
      },
    })
    expect(await emptyTrash([created.id])).toEqual({ deleted: 0, failed: 1 })
  })

  it("keeps a furniture save made while a rename was under way", async () => {
    const created = await createWorkspaceProject({
      name: "옛 이름",
      origin: { kind: "blank" },
    })
    const open = await readWorkspaceProject(created.id)
    const getItem = (key: string) => values.get(key) ?? null
    const saves: Promise<unknown>[] = []
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => {
        const value = getItem(key)
        // Another tab saves right after the rename has read the project.
        if (key === localProjectKey(created.id) && !saves.length)
          saves.push(
            Promise.resolve().then(() =>
              saveProject({
                ...open,
                furniture: [makeFurniture("table-oak", 2, 2)],
              })
            )
          )
        return value
      },
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    })
    await renameProject(created.id, "새 이름")
    await Promise.all(saves)
    const stored = readLocalProject(created.id).project!
    expect(stored.name).toBe("새 이름")
    expect(stored.furniture).toHaveLength(1)
  })

  it("keeps a rename when an editor opened earlier saves", async () => {
    const created = await createWorkspaceProject({
      name: "옛 이름",
      origin: { kind: "blank" },
    })
    const open = await readWorkspaceProject(created.id)
    await renameProject(created.id, "새 이름")
    await saveProject({
      ...open,
      furniture: [makeFurniture("table-oak", 2, 2)],
    })
    expect(readLocalProject(created.id).project!.name).toBe("새 이름")
  })

  it("refuses a save from a tab that missed another tab's save", async () => {
    const created = await createWorkspaceProject({
      name: "두 탭",
      origin: { kind: "blank" },
    })
    const tabA = await readWorkspaceProject(created.id)
    const tabB = await readWorkspaceProject(created.id)
    await saveProject({
      ...tabA,
      furniture: [makeFurniture("table-oak", 2, 2)],
    })
    await expect(
      saveProject({ ...tabB, furniture: [makeFurniture("chair-shell", 1, 1)] })
    ).rejects.toMatchObject({ status: 409 })
    expect(readLocalProject(created.id).project!.furniture[0].catalogId).toBe(
      "table-oak"
    )
  })

  it("saves an editor change under the project's cross-tab lock", async () => {
    const created = await createWorkspaceProject({
      name: "잠긴 집",
      origin: { kind: "blank" },
    })
    const open = await readWorkspaceProject(created.id)
    const locks = lockManager()
    const request = vi.spyOn(locks, "request")
    vi.stubGlobal("navigator", { locks })
    await saveProject({
      ...open,
      furniture: [makeFurniture("table-oak", 2, 2)],
    })
    expect(request).toHaveBeenCalledWith(
      `kokoro-project:${created.id}`,
      expect.any(Function)
    )
  })

  it("drops a save still waiting for the lock once its editor has closed", async () => {
    const created = await createWorkspaceProject({
      name: "닫힌 편집기",
      origin: { kind: "blank" },
    })
    const open = await readWorkspaceProject(created.id)
    const locks = lockManager()
    vi.stubGlobal("navigator", { locks })
    let release!: () => void
    void locks.request(
      `kokoro-project:${created.id}`,
      () => new Promise<void>((resolve) => (release = resolve))
    )
    const client = new QueryClient()
    let editorOpen = true
    const saving = executeProjectMutation(
      client,
      saveProjectMutationOptions(client, created.id),
      { ...open, furniture: [makeFurniture("table-oak", 2, 2)] },
      () => editorOpen
    )
    await Promise.resolve()
    editorOpen = false
    release()
    await expect(saving).rejects.toBeInstanceOf(WriteCancelledError)
    expect(readLocalProject(created.id).project!.furniture).toEqual([])
  })

  it("keeps folders and moves projects back to the root when a folder is deleted", async () => {
    const folder = await createFolder("아이디어")
    const created = await createWorkspaceProject({
      name: "거실",
      origin: { kind: "blank" },
    })
    await moveProjectToFolder(created.id, folder.id)
    await renameFolder(folder.id, "거실 아이디어")
    let workspace = await listWorkspace()
    expect(workspace.folders).toEqual([
      expect.objectContaining({ id: folder.id, name: "거실 아이디어" }),
    ])
    expect(workspace.projects[0].meta.folderId).toBe(folder.id)

    await deleteFolder(folder.id)
    workspace = await listWorkspace()
    expect(workspace.folders).toEqual([])
    expect(workspace.projects[0].meta.folderId).toBeNull()
    await expect(createFolder(" ")).rejects.toThrow()
    await expect(moveProjectToFolder(created.id, "missing")).rejects.toThrow()
  })

  it("imports an exported project JSON as a new project and rejects other files", async () => {
    const exported = { ...structuredClone(sampleProject), name: "내보낸 집" }
    const file = new File([JSON.stringify(exported)], "집.json", {
      type: "application/json",
    })
    const imported = await importProjectFile(file)
    expect(imported.id).not.toBe(sampleProject.id)
    expect(imported.name).toBe("내보낸 집")
    expect(imported.furniture).toHaveLength(sampleProject.furniture.length)
    expect(imported.meta.origin).toEqual({ kind: "import", label: "집.json" })

    await expect(
      importProjectFile(new File(["{"], "깨진.json"))
    ).rejects.toThrow("코코로 프로젝트 파일")
  })

  it("lists the pre-workspace demo save", async () => {
    values.set(
      legacyProjectKey,
      JSON.stringify({ ...structuredClone(sampleProject), name: "예전 작업" })
    )
    const { projects } = await listWorkspace()
    expect(projects.map((item) => item.name)).toEqual(["예전 작업"])
  })

  it("skips unreadable project bodies instead of failing the whole list", async () => {
    const created = await createWorkspaceProject({
      name: "정상",
      origin: { kind: "blank" },
    })
    const broken = await createWorkspaceProject({
      name: "깨질 집",
      origin: { kind: "blank" },
    })
    values.set(localProjectKey(broken.id), "{")
    const workspace = await listWorkspace()
    expect(workspace.projects.map((item) => item.id)).toEqual([created.id])
    expect(workspace.unreadable).toEqual([broken.id])
  })
})

describe("project sorting and stats", () => {
  const base = {
    room: undefined,
    furniture: [],
    stats: projectStats({ room: undefined, furniture: [] }),
  }
  const meta = (id: string, createdAt: string) => ({
    id,
    createdAt,
    openedAt: null,
    bookmarked: false,
    folderId: null,
    trashedAt: null,
    origin: { kind: "blank" as const },
  })
  const projects = [
    {
      ...base,
      id: "a",
      name: "나 집",
      updatedAt: "2026-03-01",
      meta: meta("a", "2026-01-01"),
    },
    {
      ...base,
      id: "b",
      name: "가 집",
      updatedAt: "2026-02-01",
      meta: meta("b", "2026-01-03"),
    },
    {
      ...base,
      id: "c",
      name: "다 집",
      updatedAt: "2026-04-01",
      meta: meta("c", "2026-01-02"),
    },
  ]

  it.each([
    ["updated-desc", ["c", "a", "b"]],
    ["updated-asc", ["b", "a", "c"]],
    ["created-desc", ["b", "c", "a"]],
    ["created-asc", ["a", "c", "b"]],
    ["name-asc", ["b", "a", "c"]],
    ["name-desc", ["c", "a", "b"]],
  ] as const)("sorts by %s", (sort, ids) => {
    expect(sortProjects(projects, sort).map((item) => item.id)).toEqual(ids)
    expect(projects.map((item) => item.id)).toEqual(["a", "b", "c"])
  })
})

function storedFloors(projectId: string) {
  return readLocalProject(projectId).project?.floors
}

describe("projects with several floors", () => {
  it("keeps upper floors when importing an exported project", async () => {
    const file = new File([JSON.stringify(twoFloorProject())], "집.json")
    const imported = await importProjectFile(file)
    const floors = storedFloors(imported.id)
    expect(floors?.map((floor) => floor.id)).toEqual(["floor-1", "floor-up"])
    expect(floors?.[1].furniture?.[0].catalogId).toBe("chair-shell")
  })

  it("keeps upper floors when duplicating a local project", async () => {
    const imported = await importProjectFile(
      new File([JSON.stringify(twoFloorProject())], "집.json")
    )
    const copy = await duplicateProject(imported.id)
    const floors = storedFloors(copy.id)
    expect(floors).toHaveLength(2)
    expect(floors?.[1].furniture?.[0].id).not.toBe(
      storedFloors(imported.id)?.[1].furniture?.[0].id
    )
  })
})
