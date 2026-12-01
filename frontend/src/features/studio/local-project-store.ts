import { sampleProject } from "./data"
import { canonicalProject, projectOnFloor } from "./floors"
import {
  assertFurnitureWrite,
  maxStoredProjectLength,
  parseStoredProject,
} from "./project-validation"
import type { Project } from "./types"

// Existing installations and older clients read the open house from this slot.
// Houses kept in the library use the same per-project key as the home prototype.
const activeKey = "kokoro-remodel-project-v1"
const prefix = "kokoro-project-v2:"
const removed = "null"

function withProjectMetadata<T>(validated: T, stored: unknown): T {
  if (Array.isArray(validated) && Array.isArray(stored))
    return validated.map((value, i) =>
      withProjectMetadata(value, stored[i])
    ) as T
  if (
    validated === null ||
    typeof validated !== "object" ||
    stored === null ||
    typeof stored !== "object"
  )
    return validated
  // Keep metadata from newer clients. Canonical values and array order always come from validation.
  const original = stored as Record<string, unknown>
  const entries = Object.entries(validated).map(([key, value]) => [
    key,
    withProjectMetadata(value, original[key]),
  ])
  return { ...original, ...Object.fromEntries(entries) } as T
}

function decode(raw: string): Project {
  if (raw.length > maxStoredProjectLength)
    throw new Error("프로젝트가 너무 커서 읽지 못했어요.")
  const data = JSON.parse(raw)
  return withProjectMetadata(parseStoredProject(data), data)
}

function archive(id: string) {
  return prefix + id
}

function previousTrash() {
  const raw = localStorage.getItem("kokoro-workspace-v1")
  const ids = new Set<string>()
  if (!raw) return ids
  try {
    const index = JSON.parse(raw)
    if (index?.version === 1 && Array.isArray(index.projects))
      for (const entry of index.projects)
        if (typeof entry?.id === "string" && entry.trashedAt) ids.add(entry.id)
  } catch {
    /* The previous workspace metadata is optional. */
  }
  return ids
}

function freshPreview(): Project {
  const sample = structuredClone(sampleProject)
  if (localStorage.getItem(archive(sample.id)) === removed)
    sample.id = crypto.randomUUID()
  return sample
}

function checked(project: Project): Project {
  const stored = canonicalProject(project)
  assertFurnitureWrite(stored.furniture)
  for (const floor of stored.floors ?? [])
    if (floor.furniture) assertFurnitureWrite(floor.furniture)
  return withProjectMetadata(parseStoredProject(stored), stored)
}

function store(key: string, data: string) {
  if (data.length > maxStoredProjectLength)
    throw new Error(
      "프로젝트가 너무 커서 기기에 저장하지 못했어요. 항목 수를 줄여 주세요."
    )
  try {
    localStorage.setItem(key, data)
  } catch (cause) {
    const quota = cause instanceof Error && cause.name === "QuotaExceededError"
    throw new Error(
      quota
        ? "기기의 저장 공간이 부족해 저장하지 못했어요. 편집 내용은 화면에 남아 있어요. 공간을 확보한 뒤 다시 저장해 주세요."
        : "기기 저장소에 저장하지 못했어요. 편집 내용은 화면에 남아 있어요. 브라우저 저장 권한을 확인한 뒤 다시 저장해 주세요.",
      { cause }
    )
  }
}

function write<T>(operation: () => T): Promise<T> {
  const locks =
    typeof window === "undefined" ? undefined : window.navigator.locks
  return locks
    ? locks.request("kokoro-local-library", operation)
    : Promise.resolve().then(operation)
}

export function readSavedProjectWithRecovery(): {
  project: Project
  recovery: "corrupt" | "unavailable" | null
} {
  let raw: string | null
  try {
    raw = localStorage.getItem(activeKey)
    if (raw === null) {
      const previousId = localStorage.getItem("kokoro-active-local-project-v1")
      if (previousId && !previousTrash().has(previousId)) {
        const previous = localStorage.getItem(archive(previousId))
        if (previous && previous !== removed) raw = previous
      }
      if (raw === null) return { project: freshPreview(), recovery: null }
    }
  } catch {
    return { project: structuredClone(sampleProject), recovery: "unavailable" }
  }
  try {
    return { project: decode(raw), recovery: null }
  } catch {
    return { project: structuredClone(sampleProject), recovery: "corrupt" }
  }
}

export function getLocalProject(id: string): Project {
  const active = localStorage.getItem(activeKey)
  if (active) {
    const current = decode(active)
    if (current.id === id) return current
  }
  const value = localStorage.getItem(archive(id))
  if (!value || value === removed || previousTrash().has(id))
    throw new Error("이 기기에서 프로젝트를 찾을 수 없어요.")
  const project = decode(value)
  if (project.id !== id)
    throw new Error("저장된 프로젝트의 ID를 확인할 수 없어요.")
  return project
}

export function listLocalProjects(): Project[] {
  const projects = new Map<string, Project>()
  const trashed = previousTrash()
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(prefix)) continue
    const value = localStorage.getItem(key)
    if (!value || value === removed) continue
    try {
      const project = decode(value)
      if (key === archive(project.id) && !trashed.has(project.id))
        projects.set(project.id, project)
    } catch {
      /* A damaged archive is left untouched while other homes remain available. */
    }
  }
  const active = localStorage.getItem(activeKey)
  if (active) {
    const project = decode(active)
    projects.set(project.id, project)
  }
  return [...projects.values()].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  )
}

export function saveLocalProject(project: Project) {
  return write(() => {
    const valid = checked(project)
    const raw = localStorage.getItem(activeKey)
    const current = raw ? decode(raw) : null
    const key = archive(project.id)
    if (current?.id !== project.id && localStorage.getItem(key) === removed)
      throw new Error(
        "다른 창에서 삭제한 프로젝트예요. 내 프로젝트에서 다른 집을 열어 주세요."
      )
    store(
      current && current.id !== project.id ? key : activeKey,
      JSON.stringify(valid)
    )
    return projectOnFloor(valid, project.activeFloorId)
  })
}

function activate(project: Project, previous: Project) {
  const valid = checked(project)
  const raw = localStorage.getItem(activeKey)
  const current = raw ? decode(raw) : previous
  // Only change the active slot after the previous house has a durable copy.
  if (current.id !== valid.id)
    store(archive(current.id), raw ?? JSON.stringify(checked(current)))
  store(activeKey, JSON.stringify(valid))
  return projectOnFloor(valid, project.activeFloorId)
}

export function activateLocalProject(
  project: Project,
  previous: Project,
  options: { existing?: boolean; isCurrent?: () => boolean } = {}
) {
  return write(() => {
    if (options.isCurrent && !options.isCurrent())
      throw new Error("다른 프로젝트로 이동해 요청을 취소했어요.")
    return activate(
      options.existing ? getLocalProject(project.id) : project,
      previous
    )
  })
}

export function deleteLocalProject(id: string, current: Project) {
  return write(() => {
    getLocalProject(id)
    const activeRaw = localStorage.getItem(activeKey)
    const activeId = activeRaw
      ? decode(activeRaw).id
      : readSavedProjectWithRecovery().project.id
    const alternative = listLocalProjects().find((item) => item.id !== id)
    const key = archive(id)
    const prior = localStorage.getItem(key)
    store(key, removed)
    try {
      if (activeId === id) {
        if (alternative) store(activeKey, JSON.stringify(alternative))
        else localStorage.removeItem(activeKey)
      }
    } catch (cause) {
      if (prior === null) localStorage.removeItem(key)
      else store(key, prior)
      throw cause
    }
    return current.id === id ? (alternative ?? freshPreview()) : null
  })
}
