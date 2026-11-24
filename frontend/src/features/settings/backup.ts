import {
  createFolder,
  createWorkspaceProject,
  listWorkspace,
  setProjectBookmarked,
  trashProject,
} from "@/features/home/workspace-store"
import {
  readLocalProject,
  readWorkspaceIndex,
} from "@/features/studio/local-project-store"
import { parseStoredProject } from "@/features/studio/project-validation"
import type { Project } from "@/features/studio/types"

const backupKind = "kokoro-backup"
/** Keeps a pasted multi-gigabyte file from freezing the tab. */
export const maxBackupBytes = 50 * 1024 * 1024

export function createBackup() {
  const workspace = readWorkspaceIndex()
  const projects: Project[] = []
  for (const meta of workspace.projects) {
    const { project } = readLocalProject(meta.id)
    if (project) projects.push(project)
  }
  return {
    kind: backupKind,
    version: 1,
    exportedAt: new Date().toISOString(),
    workspace,
    projects,
  }
}

export function downloadBackup() {
  const backup = createBackup()
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(backup)], { type: "application/json" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = `kokoro-backup-${backup.exportedAt.slice(0, 10)}.json`
  link.click()
  URL.revokeObjectURL(url)
  return backup.projects.length
}

const invalidBackup =
  "코코로 백업 파일이 아니에요. 설정에서 내려받은 백업 파일을 골라 주세요."

function record(value: unknown) {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null
}

export async function restoreBackup(text: string) {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (cause) {
    throw new Error(invalidBackup, { cause })
  }
  const backup = record(parsed)
  if (
    backup?.kind !== backupKind ||
    backup.version !== 1 ||
    !Array.isArray(backup.projects)
  )
    throw new Error(invalidBackup)

  const workspace = record(backup.workspace)
  const metas = new Map<string, Record<string, unknown>>()
  for (const item of Array.isArray(workspace?.projects)
    ? workspace.projects
    : []) {
    const meta = record(item)
    if (typeof meta?.id === "string") metas.set(meta.id, meta)
  }
  const folderNames = new Map<string, string>()
  for (const item of Array.isArray(workspace?.folders)
    ? workspace.folders
    : []) {
    const folder = record(item)
    if (typeof folder?.id === "string" && typeof folder.name === "string")
      folderNames.set(folder.id, folder.name)
  }

  const existing = new Map(
    (await listWorkspace()).folders.map((folder) => [folder.name, folder.id])
  )
  async function folderFor(backupFolderId: unknown) {
    if (typeof backupFolderId !== "string") return null
    const name = folderNames.get(backupFolderId)
    if (!name) return null
    const found = existing.get(name)
    if (found) return found
    try {
      const created = await createFolder(name)
      existing.set(name, created.id)
      return created.id
    } catch {
      return null
    }
  }

  let restored = 0
  let skipped = 0
  for (const item of backup.projects) {
    let project: Project
    try {
      project = parseStoredProject(item)
    } catch {
      skipped++
      continue
    }
    const meta = metas.get(project.id)
    const created = await createWorkspaceProject({
      name: project.name,
      room: project.room,
      furniture: project.furniture,
      floors: project.floors,
      origin: { kind: "import", label: "백업 복원" },
      folderId: await folderFor(meta?.folderId),
    })
    if (meta?.bookmarked === true) await setProjectBookmarked(created.id, true)
    if (typeof meta?.trashedAt === "string") await trashProject(created.id)
    restored++
  }
  return { restored, skipped }
}
