import { useMemo, useSyncExternalStore } from "react"
import { activeFloorId } from "./floors"
import type { Project } from "./types"

const preference = "kokoro-furniture-visibility-v1"
const changed = preference + "-changed"

export function furnitureViewScope(
  project: Project,
  server: boolean,
  username?: string
) {
  return (
    preference +
    JSON.stringify([
      server ? "server" : "guest",
      server ? (username ?? null) : null,
      project.id,
      activeFloorId(project),
    ])
  )
}

export function storeFurnitureVisibility(
  scope: string,
  id: string,
  hidden: boolean
) {
  const key = scope + JSON.stringify(id)
  if (hidden) localStorage.setItem(key, "1")
  else localStorage.removeItem(key)
  window.dispatchEvent(new Event(changed))
}

function subscribe(notify: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === null || event.key.startsWith(preference)) notify()
  }
  window.addEventListener("storage", onStorage)
  window.addEventListener(changed, notify)
  return () => {
    window.removeEventListener("storage", onStorage)
    window.removeEventListener(changed, notify)
  }
}

// A key per placed item lets independently edited tabs change different items without overwriting each other.
export function useFurnitureVisibility(project: Project, scope: string) {
  const snapshot = useSyncExternalStore(subscribe, () => {
    try {
      return JSON.stringify(
        project.furniture.flatMap(({ id }) =>
          localStorage.getItem(scope + JSON.stringify(id)) === "1" ? [id] : []
        )
      )
    } catch {
      return "[]"
    }
  })
  return useMemo(() => new Set<string>(JSON.parse(snapshot)), [snapshot])
}
