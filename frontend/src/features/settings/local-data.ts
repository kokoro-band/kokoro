import { activityStorageKey } from "@/features/activity/activity-log"
import {
  forgetLocalProjects,
  legacyProjectKey,
  localProjectKey,
  readServerWorkspaceIndex,
  readWorkspaceIndex,
} from "@/features/studio/local-project-store"

import { renderDatabaseName } from "@/features/render/render-store"
import { preferencesKey } from "./preferences"

const prefix = "kokoro-"

/**
 * Fixed keys Kokoro writes. Mirrors the private names in
 * `local-project-store.ts` and `HomeShell.tsx`; keep them in sync.
 */
const fixedKeys = [
  legacyProjectKey,
  "kokoro-workspace-v1",
  "kokoro-workspace-legacy-imported-v1",
  "kokoro-active-local-project-v1",
  "kokoro-server-workspace-v1",
  "kokoro-home-sidebar-collapsed",
  preferencesKey,
  activityStorageKey,
  // Written by an earlier build to remember seen release notes.
  "kokoro-updates-seen-v1",
]

function kokoroKeys() {
  const keys = new Set(fixedKeys)
  for (const meta of readWorkspaceIndex().projects)
    keys.add(localProjectKey(meta.id))
  for (const meta of readServerWorkspaceIndex().projects)
    keys.add(localProjectKey(meta.id))
  try {
    if (typeof localStorage.key === "function")
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i)
        if (key?.startsWith(prefix)) keys.add(key)
      }
  } catch {
    // The known keys are enough.
  }
  return [...keys]
}

export function localDataUsage() {
  let bytes = 0
  try {
    for (const key of kokoroKeys()) {
      const value = localStorage.getItem(key)
      // Browsers keep strings as UTF-16, so each character costs two bytes.
      if (value !== null) bytes += (key.length + value.length) * 2
    }
  } catch {
    // Report what was readable.
  }
  return { projects: readWorkspaceIndex().projects.length, bytes }
}

export async function siteStorageEstimate() {
  try {
    if (!navigator.storage?.estimate) return null
    const { usage, quota } = await navigator.storage.estimate()
    return usage === undefined ? null : { usage, quota: quota ?? null }
  } catch {
    return null
  }
}

export async function wipeLocalData() {
  for (const key of kokoroKeys()) localStorage.removeItem(key)
  forgetLocalProjects()
  if (typeof indexedDB !== "undefined") {
    const names = new Set([renderDatabaseName])
    try {
      for (const database of (await indexedDB.databases?.()) ?? [])
        if (database.name?.startsWith("kokoro")) names.add(database.name)
    } catch {
      // The known database is still deleted below.
    }
    await Promise.all([...names].map(deleteDatabase))
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new StorageEvent("storage", { key: null }))
}

function deleteDatabase(name: string) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () =>
      reject(new Error("렌더 이미지를 지우지 못했어요. 다시 시도해 주세요."))
    request.onblocked = () =>
      reject(
        new Error(
          "다른 탭에서 코코로가 열려 있어 렌더 이미지를 지우지 못했어요. 다른 탭을 닫고 다시 시도해 주세요."
        )
      )
  })
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  const units = ["KB", "MB", "GB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`
}
