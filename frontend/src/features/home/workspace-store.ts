import { request } from "@/lib/http-client"
import { renderStore } from "@/features/render/render-store"
import { sampleProject } from "@/features/studio/data"
import { furniturePrice, roomArea } from "@/features/studio/house-navigation"
import {
  maxProjectNameGraphemes,
  projectNameError,
} from "@/features/studio/input-limits"
import {
  isProjectId,
  newMeta,
  readLocalProject,
  readServerWorkspaceIndex,
  readWorkspaceIndex,
  removeLocalProject,
  withProjectLock,
  writeLocalProject,
  writeServerWorkspaceIndex,
  writeWorkspaceIndex,
  type WorkspaceIndex,
} from "@/features/studio/local-project-store"
import {
  isServerMode,
  requireProjectRevision,
} from "@/features/studio/project-api"
import {
  maxStoredProjectLength,
  parseStoredProject,
} from "@/features/studio/project-validation"
import { floorEntries } from "@/features/studio/floors"
import { squareMetersPerPyeong } from "@/features/studio/room-builder"
import type {
  Furniture,
  Project,
  ProjectFloor,
  RoomModel,
} from "@/features/studio/types"

import type {
  ProjectMeta,
  ProjectOrigin,
  ProjectSort,
  ProjectStats,
  ProjectSummary,
  WorkspaceFolder,
} from "./types"

const maxFolderNameLength = 40

export type Workspace = {
  projects: ProjectSummary[]
  folders: WorkspaceFolder[]
  unreadable: string[]
}

function readIndex() {
  return isServerMode ? readServerWorkspaceIndex() : readWorkspaceIndex()
}

function writeIndex(index: WorkspaceIndex) {
  if (isServerMode) writeServerWorkspaceIndex(index)
  else writeWorkspaceIndex(index)
}

function updateMeta(
  projectId: string,
  update: (meta: ProjectMeta) => ProjectMeta,
  fallback?: ProjectMeta
) {
  const index = readIndex()
  const current =
    index.projects.find((meta) => meta.id === projectId) ?? fallback
  if (!current) throw new Error("프로젝트를 찾을 수 없어요.")
  const next = update(current)
  writeIndex({
    ...index,
    projects: index.projects.some((meta) => meta.id === projectId)
      ? index.projects.map((meta) => (meta.id === projectId ? next : meta))
      : [...index.projects, next],
  })
  return next
}

export function projectStats(
  project: Pick<Project, "room" | "furniture" | "floors" | "activeFloorId">
): ProjectStats {
  const entries = floorEntries(project)
  const rooms = entries.flatMap((entry) => entry.room?.rooms ?? [])
  const furniture = entries.flatMap((entry) => entry.furniture)
  const area = rooms.length
    ? rooms.reduce((sum, room) => sum + roomArea(room), 0)
    : null
  return {
    areaSquareMeters: area === null ? null : Math.round(area * 10) / 10,
    areaPyeong:
      area === null
        ? null
        : Math.round((area / squareMetersPerPyeong) * 10) / 10,
    roomCount: rooms.length,
    furnitureCount: furniture.length,
    estimatedCost: furniture.reduce(
      (sum, item) => sum + furniturePrice(item),
      0
    ),
    floorCount: entries.length,
  }
}

function summarize(project: Project, meta: ProjectMeta): ProjectSummary {
  return {
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    room: project.room,
    furniture: project.furniture,
    meta,
    stats: projectStats(project),
  }
}

function checkedName(name: string) {
  const trimmed = name.trim()
  const error = projectNameError(trimmed)
  if (error) throw new Error(error)
  return trimmed
}

function freshFurniture(items: Furniture[]) {
  return items.map((item) => ({ ...item, id: crypto.randomUUID() }))
}

function emptyFloorPlan(): Project["floorPlan"] {
  return {
    fileName: "",
    size: 0,
    status: "EMPTY",
    progress: 0,
    uploadedAt: null,
  }
}

function draftProject(input: {
  name: string
  room?: RoomModel
  furniture?: Furniture[]
  floors?: ProjectFloor[]
}): Project {
  const room = input.room ? structuredClone(input.room) : undefined
  return {
    id: crypto.randomUUID(),
    name: input.name,
    roomType: sampleProject.roomType,
    dimensions: room
      ? {
          width: room.bounds.width,
          depth: room.bounds.depth,
          height: room.wallHeight,
        }
      : structuredClone(sampleProject.dimensions),
    room,
    floorPlan: emptyFloorPlan(),
    furniture: freshFurniture(input.furniture ?? []),
    ...(input.floors?.length
      ? {
          floors: input.floors.map((floor) => ({
            ...structuredClone(floor),
            ...(floor.furniture
              ? { furniture: freshFurniture(floor.furniture) }
              : {}),
          })),
        }
      : {}),
    updatedAt: new Date().toISOString(),
  }
}

function storageError(cause: unknown) {
  const quota = cause instanceof Error && cause.name === "QuotaExceededError"
  return new Error(
    quota
      ? "기기의 저장 공간이 부족해 프로젝트를 저장하지 못했어요. 쓰지 않는 프로젝트를 지운 뒤 다시 시도해 주세요."
      : "기기 저장소에 저장하지 못했어요. 브라우저 저장 권한을 확인해 주세요.",
    { cause }
  )
}

async function serverCreate(project: Project) {
  return request<Project>({
    url: "/projects",
    method: "POST",
    data: {
      name: project.name,
      roomType: project.roomType,
      dimensions: project.dimensions,
      ...(project.room ? { room: project.room } : {}),
      furniture: project.furniture,
      ...(project.floors?.length ? { floors: project.floors } : {}),
    },
  })
}

function storeNewOrFallback(
  project: Project,
  origin: ProjectOrigin,
  folderId?: string | null
) {
  try {
    return storeNew(project, origin, folderId)
  } catch {
    // The project exists on the server; only this browser's label is lost.
    return { ...newMeta(project.id, origin), folderId: folderId ?? null }
  }
}

function storeNew(
  project: Project,
  origin: ProjectOrigin,
  folderId?: string | null
) {
  const meta = { ...newMeta(project.id, origin), folderId: folderId ?? null }
  const index = readIndex()
  writeIndex({
    ...index,
    projects: [...index.projects.filter((item) => item.id !== meta.id), meta],
  })
  return meta
}

export async function createWorkspaceProject(input: {
  name: string
  room?: RoomModel
  furniture?: Furniture[]
  floors?: ProjectFloor[]
  origin: ProjectOrigin
  folderId?: string | null
}): Promise<ProjectSummary> {
  const draft = parseStoredProject(
    draftProject({ ...input, name: checkedName(input.name) })
  )
  if (isServerMode) {
    const saved = await serverCreate(draft)
    return summarize(
      saved,
      storeNewOrFallback(saved, input.origin, input.folderId)
    )
  }
  try {
    writeLocalProject(draft, input.origin)
    const meta =
      input.folderId != null
        ? updateMeta(draft.id, (meta) => ({
            ...meta,
            folderId: input.folderId ?? null,
          }))
        : (readIndex().projects.find((meta) => meta.id === draft.id) ??
          newMeta(draft.id, input.origin))
    return summarize(draft, meta)
  } catch (cause) {
    throw storageError(cause)
  }
}

export async function listWorkspace(): Promise<Workspace> {
  const index = readIndex()
  if (isServerMode) {
    const projects = await request<Project[]>({ url: "/projects" })
    const metas = new Map(index.projects.map((meta) => [meta.id, meta]))
    return {
      projects: projects
        .filter((project) => isProjectId(project.id))
        .map((project) =>
          summarize(
            project,
            metas.get(project.id) ??
              newMeta(project.id, { kind: "blank" }, project.updatedAt)
          )
        ),
      folders: index.folders,
      unreadable: [],
    }
  }
  const projects: ProjectSummary[] = []
  const unreadable: string[] = []
  for (const meta of index.projects) {
    const result = readLocalProject(meta.id)
    if (result.project) projects.push(summarize(result.project, meta))
    else unreadable.push(meta.id)
  }
  return { projects, folders: index.folders, unreadable }
}

export async function readWorkspaceProject(projectId: string) {
  if (isServerMode) return request<Project>({ url: `/projects/${projectId}` })
  const result = readLocalProject(projectId)
  if (!result.project) throw new Error("프로젝트를 찾을 수 없어요.")
  return result.project
}

function isListed(projectId: string) {
  return readIndex().projects.some((meta) => meta.id === projectId)
}

export function renameProject(projectId: string, name: string) {
  return withProjectLock(projectId, () => rename(projectId, name))
}

async function rename(projectId: string, name: string) {
  const nextName = checkedName(name)
  if (isServerMode) {
    const current = await readWorkspaceProject(projectId)
    return request<Project>({
      url: `/projects/${projectId}`,
      method: "PATCH",
      data: {
        name: nextName,
        expectedRevision: requireProjectRevision(current),
      },
    })
  }
  // Rename only the name of the project as stored right now, so a save made
  // meanwhile is kept.
  const current = isListed(projectId)
    ? readLocalProject(projectId).project
    : null
  if (!current) throw new Error("프로젝트를 찾을 수 없어요.")
  const renamed = parseStoredProject({
    ...current,
    name: nextName,
    updatedAt: new Date().toISOString(),
  })
  try {
    writeLocalProject(renamed)
  } catch (cause) {
    throw storageError(cause)
  }
  return renamed
}

function copyName(name: string) {
  const suffix = " 사본"
  const segment = (text: string) =>
    [
      ...new Intl.Segmenter("ko", { granularity: "grapheme" }).segment(text),
    ].map((part) => part.segment)
  const room = maxProjectNameGraphemes - segment(suffix).length
  return `${segment(name).slice(0, room).join("")}${suffix}`
}

export async function duplicateProject(projectId: string) {
  const source = await readWorkspaceProject(projectId)
  const origin: ProjectOrigin = { kind: "duplicate", label: source.name }
  const sourceMeta = readIndex().projects.find((meta) => meta.id === projectId)
  if (isServerMode) {
    const saved = await request<Project>({
      url: `/projects/${projectId}/duplicate`,
      method: "POST",
      data: { name: copyName(source.name) },
    })
    return summarize(
      saved,
      storeNewOrFallback(saved, origin, sourceMeta?.folderId)
    )
  }
  return createWorkspaceProject({
    name: copyName(source.name),
    room: source.room,
    furniture: source.furniture,
    floors: source.floors,
    origin,
    folderId: sourceMeta?.folderId ?? null,
  })
}

function metaFallback(projectId: string) {
  return newMeta(projectId, { kind: "blank" })
}

export async function setProjectBookmarked(
  projectId: string,
  bookmarked: boolean
) {
  return updateMeta(
    projectId,
    (meta) => ({ ...meta, bookmarked }),
    isServerMode ? metaFallback(projectId) : undefined
  )
}

export async function markProjectOpened(projectId: string) {
  return updateMeta(
    projectId,
    (meta) => ({ ...meta, openedAt: new Date().toISOString() }),
    isServerMode ? metaFallback(projectId) : undefined
  )
}

export async function moveProjectToFolder(
  projectId: string,
  folderId: string | null
) {
  if (folderId !== null && !readIndex().folders.some((f) => f.id === folderId))
    throw new Error("폴더를 찾을 수 없어요.")
  return updateMeta(
    projectId,
    (meta) => ({ ...meta, folderId }),
    isServerMode ? metaFallback(projectId) : undefined
  )
}

export function trashProject(projectId: string) {
  return withProjectLock(projectId, async () =>
    updateMeta(
      projectId,
      (meta) => ({ ...meta, trashedAt: new Date().toISOString() }),
      isServerMode ? metaFallback(projectId) : undefined
    )
  )
}

export function restoreProject(projectId: string) {
  return withProjectLock(projectId, async () =>
    updateMeta(projectId, (meta) => ({ ...meta, trashedAt: null }))
  )
}

class NotInTrashError extends Error {
  constructor() {
    super("휴지통에 없는 프로젝트라 지우지 않았어요.")
  }
}

export function deleteProjectPermanently(projectId: string) {
  return withProjectLock(projectId, () => deletePermanently(projectId))
}

async function deletePermanently(projectId: string) {
  // Re-read the trash right before deleting: another tab may have restored it.
  if (
    !readIndex().projects.some(
      (meta) => meta.id === projectId && meta.trashedAt !== null
    )
  )
    throw new NotInTrashError()
  if (isServerMode) {
    await request<void>({ url: `/projects/${projectId}`, method: "DELETE" })
    const index = readIndex()
    writeIndex({
      ...index,
      projects: index.projects.filter((meta) => meta.id !== projectId),
    })
  } else {
    removeLocalProject(projectId)
  }
  // Renders live in IndexedDB on this device; a failed cleanup must not undo the delete.
  await renderStore.deleteRendersForProject(projectId).catch(() => {})
}

/** Deletes the confirmed projects that are still in the trash, one at a time. */
export async function emptyTrash(projectIds: readonly string[]) {
  let deleted = 0
  let failed = 0
  for (const id of projectIds) {
    try {
      await deleteProjectPermanently(id)
      deleted++
    } catch (error) {
      // Restored or already gone projects are skipped; real failures are reported.
      if (!(error instanceof NotInTrashError)) failed++
    }
  }
  return { deleted, failed }
}

function checkedFolderName(name: string) {
  const trimmed = name.trim()
  if (!trimmed) throw new Error("폴더 이름을 입력해 주세요.")
  if (trimmed.length > maxFolderNameLength)
    throw new Error(
      `폴더 이름은 ${maxFolderNameLength}자 이내로 입력해 주세요.`
    )
  return trimmed
}

export async function createFolder(name: string) {
  const folder: WorkspaceFolder = {
    id: crypto.randomUUID(),
    name: checkedFolderName(name),
    createdAt: new Date().toISOString(),
  }
  const index = readIndex()
  writeIndex({ ...index, folders: [...index.folders, folder] })
  return folder
}

export async function renameFolder(folderId: string, name: string) {
  const nextName = checkedFolderName(name)
  const index = readIndex()
  if (!index.folders.some((folder) => folder.id === folderId))
    throw new Error("폴더를 찾을 수 없어요.")
  writeIndex({
    ...index,
    folders: index.folders.map((folder) =>
      folder.id === folderId ? { ...folder, name: nextName } : folder
    ),
  })
}

export async function deleteFolder(folderId: string) {
  const index = readIndex()
  writeIndex({
    ...index,
    folders: index.folders.filter((folder) => folder.id !== folderId),
    projects: index.projects.map((meta) =>
      meta.folderId === folderId ? { ...meta, folderId: null } : meta
    ),
  })
}

export async function importProjectFile(file: File) {
  const invalid = new Error(
    "코코로 프로젝트 파일이 아니에요. 프로젝트 메뉴에서 내보낸 JSON 파일을 골라 주세요."
  )
  if (file.size > maxStoredProjectLength) throw invalid
  let parsed: Project
  try {
    parsed = parseStoredProject(JSON.parse(await file.text()))
  } catch (cause) {
    throw new Error(invalid.message, { cause })
  }
  return createWorkspaceProject({
    name: parsed.name,
    room: parsed.room,
    furniture: parsed.furniture,
    floors: parsed.floors,
    origin: { kind: "import", label: file.name.slice(0, 80) },
  })
}

export function sortProjects<
  T extends { name: string; updatedAt: string; meta: ProjectMeta },
>(projects: T[], sort: ProjectSort) {
  const collator = new Intl.Collator("ko", { numeric: true })
  const time = (value: string) => Date.parse(value) || 0
  const compare: Record<ProjectSort, (a: T, b: T) => number> = {
    "updated-desc": (a, b) => time(b.updatedAt) - time(a.updatedAt),
    "updated-asc": (a, b) => time(a.updatedAt) - time(b.updatedAt),
    "created-desc": (a, b) => time(b.meta.createdAt) - time(a.meta.createdAt),
    "created-asc": (a, b) => time(a.meta.createdAt) - time(b.meta.createdAt),
    "name-asc": (a, b) => collator.compare(a.name, b.name),
    "name-desc": (a, b) => collator.compare(b.name, a.name),
  }
  return [...projects].sort(compare[sort])
}
