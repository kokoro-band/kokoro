import { useSyncExternalStore } from "react"

export const activityStorageKey = "kokoro-activity-v1"
export const maxActivityEntries = 100

export const activityKinds = [
  "create",
  "rename",
  "duplicate",
  "trash",
  "restore",
  "delete",
  "import",
  "render",
  "backup",
  "other",
] as const
export type ActivityKind = (typeof activityKinds)[number]

export type ActivityInput = {
  kind: ActivityKind
  projectId?: string
  projectName?: string
  message: string
}

export type ActivityEntry = ActivityInput & {
  id: string
  at: string
  read: boolean
}

type ActivityLog = { entries: ActivityEntry[]; unread: number }

const empty: ActivityLog = { entries: [], unread: 0 }

function text(value: unknown, max: number) {
  return typeof value === "string" && value.length > 0
    ? value.slice(0, max)
    : undefined
}

function parseEntry(value: unknown): ActivityEntry | null {
  if (!value || typeof value !== "object") return null
  const entry = value as Record<string, unknown>
  const kind = activityKinds.find((item) => item === entry.kind)
  const id = text(entry.id, 64)
  const at = text(entry.at, 40)
  const message = text(entry.message, 200)
  if (!kind || !id || !at || !message) return null
  return {
    id,
    at,
    kind,
    message,
    read: entry.read === true,
    projectId: text(entry.projectId, 64),
    projectName: text(entry.projectName, 80),
  }
}

function parse(raw: string | null): ActivityLog {
  if (raw === null) return empty
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return empty
    const stored = value as Record<string, unknown>
    if (stored.version !== 1 || !Array.isArray(stored.entries)) return empty
    const entries = stored.entries
      .slice(0, maxActivityEntries)
      .map(parseEntry)
      .filter((entry) => entry !== null)
    return {
      entries,
      unread: entries.filter((entry) => !entry.read).length,
    }
  } catch {
    return empty
  }
}

const listeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cached = empty

function readRaw() {
  try {
    return localStorage.getItem(activityStorageKey)
  } catch {
    return null
  }
}

export function readActivity() {
  const raw = readRaw()
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = parse(raw)
  }
  return cached
}

function write(entries: ActivityEntry[]) {
  try {
    localStorage.setItem(
      activityStorageKey,
      JSON.stringify({ version: 1, entries })
    )
  } catch {
    // Notifications are a convenience. A full or blocked storage must never
  }
  listeners.forEach((listener) => listener())
}

export function recordActivity(input: ActivityInput) {
  const entry: ActivityEntry = {
    ...input,
    message: input.message.slice(0, 200),
    projectName: input.projectName?.slice(0, 80),
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    read: false,
  }
  write([entry, ...readActivity().entries].slice(0, maxActivityEntries))
}

export function markAllActivityRead() {
  write(readActivity().entries.map((entry) => ({ ...entry, read: true })))
}

export function clearActivity() {
  write([])
}

export function subscribeActivity(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === activityStorageKey) listener()
  }
  const hasWindow = typeof window !== "undefined"
  if (hasWindow) window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    if (hasWindow) window.removeEventListener("storage", onStorage)
  }
}

export function useActivityLog() {
  return useSyncExternalStore(subscribeActivity, readActivity, () => empty)
}
