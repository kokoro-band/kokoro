import type {
  ProjectMeta,
  ProjectOrigin,
  WorkspaceFolder,
} from "@/features/home/types"

import {
  maxStoredProjectLength,
  parseStoredProject,
} from "./project-validation"
import type { Project } from "./types"

/** The single-project demo save from before the workspace existed. */
export const legacyProjectKey = "kokoro-remodel-project-v1"
const workspaceKey = "kokoro-workspace-v1"
/** Set once the legacy save has been listed so a deleted one stays deleted. */
const legacyImportedKey = "kokoro-workspace-legacy-imported-v1"
const activeLocalProjectKey = "kokoro-active-local-project-v1"
const projectIdPattern = /^[A-Za-z0-9_-]{1,64}$/
const reservedIds = new Set(["__proto__", "constructor", "prototype"])
const maxFolders = 200
const maxProjects = 1000

/**
 * Editor saves, rename, trash, restore and permanent deletion of one project
 * run one at a time across tabs, so none acts on a state another is changing.
 */
// The open check of the editor whose save is starting, read synchronously by
// the local save so it can recheck it once the lock is granted.
let writeGuard: (() => boolean) | null = null

export function guardWrites<T>(isOpen: () => boolean, start: () => T) {
  writeGuard = isOpen
  try {
    return start()
  } finally {
    writeGuard = null
  }
}

export function currentWriteGuard() {
  return writeGuard ?? (() => true)
}

export function withProjectLock<T>(projectId: string, run: () => Promise<T>) {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks
  return locks ? locks.request(`kokoro-project:${projectId}`, run) : run()
}

export function localProjectKey(projectId: string) {
  return `kokoro-project-v2:${projectId}`
}

export type WorkspaceIndex = {
  version: 1
  projects: ProjectMeta[]
  folders: WorkspaceFolder[]
}

export type LocalProjectRead =
  | { project: Project; recovery: null }
  | { project: null; recovery: "missing" | "corrupt" | "unavailable" }

export function isProjectId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    projectIdPattern.test(value) &&
    !reservedIds.has(value)
  )
}

function read(key: string) {
  return localStorage.getItem(key)
}

function isoText(value: unknown): value is string {
  return typeof value === "string" && value.length <= 40 && value.length > 0
}

function parseOrigin(value: unknown): ProjectOrigin {
  if (!value || typeof value !== "object") return { kind: "blank" }
  const origin = value as Record<string, unknown>
  const label =
    typeof origin.label === "string" ? origin.label.slice(0, 80) : ""
  switch (origin.kind) {
    case "sample":
    case "legacy":
    case "blank":
      return { kind: origin.kind }
    case "template":
      return isProjectId(origin.templateId)
        ? { kind: "template", templateId: origin.templateId, label }
        : { kind: "blank" }
    case "planType":
      return isProjectId(origin.planTypeId)
        ? { kind: "planType", planTypeId: origin.planTypeId, label }
        : { kind: "blank" }
    case "import":
    case "duplicate":
    case "ai":
      return { kind: origin.kind, label }
    default:
      return { kind: "blank" }
  }
}

function parseMeta(value: unknown): ProjectMeta | null {
  if (!value || typeof value !== "object") return null
  const meta = value as Record<string, unknown>
  if (!isProjectId(meta.id) || !isoText(meta.createdAt)) return null
  return {
    id: meta.id,
    createdAt: meta.createdAt,
    openedAt: isoText(meta.openedAt) ? meta.openedAt : null,
    bookmarked: meta.bookmarked === true,
    folderId: isProjectId(meta.folderId) ? meta.folderId : null,
    trashedAt: isoText(meta.trashedAt) ? meta.trashedAt : null,
    origin: parseOrigin(meta.origin),
  }
}

function parseFolder(value: unknown): WorkspaceFolder | null {
  if (!value || typeof value !== "object") return null
  const folder = value as Record<string, unknown>
  if (
    !isProjectId(folder.id) ||
    typeof folder.name !== "string" ||
    !folder.name.trim() ||
    folder.name.length > 40 ||
    !isoText(folder.createdAt)
  )
    return null
  return { id: folder.id, name: folder.name, createdAt: folder.createdAt }
}

function unique<T extends { id: string }>(items: (T | null)[]) {
  const seen = new Set<string>()
  return items.filter((item): item is T => {
    if (!item || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

function parseIndex(raw: string | null): WorkspaceIndex {
  const empty: WorkspaceIndex = { version: 1, projects: [], folders: [] }
  if (raw === null) return empty
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return empty
    const index = value as Record<string, unknown>
    if (index.version !== 1) return empty
    const folders = unique(
      Array.isArray(index.folders)
        ? index.folders.slice(0, maxFolders).map(parseFolder)
        : []
    )
    const folderIds = new Set(folders.map((folder) => folder.id))
    const projects = unique(
      Array.isArray(index.projects)
        ? index.projects.slice(0, maxProjects).map(parseMeta)
        : []
    ).map((meta) =>
      meta.folderId && !folderIds.has(meta.folderId)
        ? { ...meta, folderId: null }
        : meta
    )
    return { version: 1, projects, folders }
  } catch {
    return empty
  }
}

function readLegacyProject(): Project | null {
  try {
    const raw = read(legacyProjectKey)
    if (raw === null || raw.length > maxStoredProjectLength) return null
    return parseStoredProject(JSON.parse(raw))
  } catch {
    return null
  }
}

function legacyImported() {
  try {
    return read(legacyImportedKey) === "1"
  } catch {
    return true
  }
}

export function newMeta(
  projectId: string,
  origin: ProjectOrigin,
  createdAt = new Date().toISOString()
): ProjectMeta {
  return {
    id: projectId,
    createdAt,
    openedAt: null,
    bookmarked: false,
    folderId: null,
    trashedAt: null,
    origin,
  }
}

export function readWorkspaceIndex(): WorkspaceIndex {
  let index: WorkspaceIndex
  try {
    index = parseIndex(read(workspaceKey))
  } catch {
    return { version: 1, projects: [], folders: [] }
  }
  if (legacyImported()) return index
  const legacy = readLegacyProject()
  if (!legacy || !isProjectId(legacy.id)) return index
  if (index.projects.some((meta) => meta.id === legacy.id)) return index
  return {
    ...index,
    projects: [
      ...index.projects,
      newMeta(legacy.id, { kind: "legacy" }, legacy.updatedAt),
    ],
  }
}

export function writeWorkspaceIndex(index: WorkspaceIndex) {
  localStorage.setItem(workspaceKey, JSON.stringify(index))
  localStorage.setItem(legacyImportedKey, "1")
}

export function updateWorkspaceIndex(
  update: (index: WorkspaceIndex) => WorkspaceIndex
) {
  const next = update(readWorkspaceIndex())
  writeWorkspaceIndex(next)
  return next
}

export function readLocalProject(projectId: string): LocalProjectRead {
  if (!isProjectId(projectId)) return { project: null, recovery: "missing" }
  let raw: string | null
  try {
    raw = read(localProjectKey(projectId))
    if (raw === null) {
      const listed = readWorkspaceIndex().projects.some(
        (meta) => meta.id === projectId
      )
      const legacy = listed ? readLegacyProject() : null
      if (legacy?.id === projectId) {
        seenProjects.add(projectId)
        return { project: legacy, recovery: null }
      }
      return { project: null, recovery: "missing" }
    }
  } catch {
    return { project: null, recovery: "unavailable" }
  }
  try {
    if (raw.length > maxStoredProjectLength) throw new Error("too large")
    const project = parseStoredProject(JSON.parse(raw))
    if (project.id !== projectId) throw new Error("mismatched id")
    seenProjects.add(projectId)
    return { project, recovery: null }
  } catch {
    // Never erase the original just because reading it failed.
    return { project: null, recovery: "corrupt" }
  }
}

export function writeLocalProject(
  project: Project,
  origin: ProjectOrigin = { kind: "blank" }
) {
  const raw = JSON.stringify(project)
  localStorage.setItem(localProjectKey(project.id), raw)
  seenProjects.add(project.id)
  const index = readWorkspaceIndex()
  if (
    !index.projects.some((meta) => meta.id === project.id) ||
    !legacyImported()
  ) {
    writeWorkspaceIndex({
      ...index,
      projects: index.projects.some((meta) => meta.id === project.id)
        ? index.projects
        : [...index.projects, newMeta(project.id, origin)],
    })
  }
}

// Projects this tab has read or written. One of them missing from storage was
// deleted here, in another tab, or by a wipe, so an open editor must not
// recreate it. Deleting never has to write anything to record this.
const seenProjects = new Set<string>()

/** After a wipe, or when starting the example afresh, nothing is left to protect. */
export function forgetLocalProjects(projectId?: string) {
  if (projectId) seenProjects.delete(projectId)
  else seenProjects.clear()
}

export function wasLocalProjectRemoved(projectId: string) {
  return (
    seenProjects.has(projectId) &&
    read(localProjectKey(projectId)) === null &&
    readLegacyProject()?.id !== projectId
  )
}

export function removeLocalProject(projectId: string) {
  localStorage.removeItem(localProjectKey(projectId))
  if (readLegacyProject()?.id === projectId)
    localStorage.removeItem(legacyProjectKey)
  updateWorkspaceIndex((index) => ({
    ...index,
    projects: index.projects.filter((meta) => meta.id !== projectId),
  }))
}

export function readActiveLocalProjectId() {
  try {
    const id = read(activeLocalProjectKey)
    if (isProjectId(id)) return id
    return readLegacyProject()?.id ?? null
  } catch {
    return null
  }
}

export function rememberActiveLocalProject(projectId: string) {
  try {
    localStorage.setItem(activeLocalProjectKey, projectId)
  } catch {
    // The open project still works when browser storage is unavailable.
  }
}

export function readActiveLocalProjectRaw() {
  const id = readActiveLocalProjectId()
  if (id === null) return null
  return (
    localStorage.getItem(localProjectKey(id)) ??
    (readLegacyProject()?.id === id
      ? localStorage.getItem(legacyProjectKey)
      : null)
  )
}

const serverWorkspaceKey = "kokoro-server-workspace-v1"

/**
 * Bookmarks, folders and trash for server projects. The server stores the
 * projects themselves; this per-browser list only organizes them.
 */
export function readServerWorkspaceIndex(): WorkspaceIndex {
  try {
    return parseIndex(read(serverWorkspaceKey))
  } catch {
    return { version: 1, projects: [], folders: [] }
  }
}

export function writeServerWorkspaceIndex(index: WorkspaceIndex) {
  localStorage.setItem(serverWorkspaceKey, JSON.stringify(index))
}
