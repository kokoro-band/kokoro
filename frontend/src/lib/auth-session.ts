export type AuthSession = { token: string; username: string; expiresAt: number }

const STORAGE_KEY = "kokoro-demo-session-v1"

/** Demo builds ask for a login before the studio opens. */
export const authRequired = import.meta.env.VITE_AUTH_MODE === "demo"

let listening = false
let loaded = false
let session: AuthSession | null = null
const listeners = new Set<() => void>()

function parse(value: unknown): AuthSession | null {
  if (!value || typeof value !== "object") return null
  const { token, username, expiresAt } = value as Record<string, unknown>
  if (
    typeof token !== "string" ||
    typeof username !== "string" ||
    typeof expiresAt !== "number" ||
    !Number.isFinite(expiresAt)
  )
    return null
  return { token, username, expiresAt }
}

function readStorage(): AuthSession | null {
  const raw = localStorage.getItem(STORAGE_KEY)
  try {
    return raw ? parse(JSON.parse(raw)) : null
  } catch {
    return null
  }
}

function onStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY && event.key !== null) return
  let next: AuthSession | null
  try {
    if (event.storageArea !== localStorage) return
    // Newer changes may already be stored by the time a background tab handles this event.
    next = readStorage()
  } catch {
    return
  }
  if (
    next?.token === session?.token &&
    next?.username === session?.username &&
    next?.expiresAt === session?.expiresAt
  )
    return
  loaded = true
  session = next
  listeners.forEach((listener) => listener())
}

function load() {
  if (!listening && typeof window !== "undefined") {
    window.addEventListener("storage", onStorage)
    listening = true
  }
  if (loaded) return
  loaded = true
  try {
    session = readStorage()
  } catch {
    session = null
  }
}

/** The stored session, or null when it is missing or past its expiry. */
export function currentSession(): AuthSession | null {
  load()
  return session && session.expiresAt > Date.now() ? session : null
}

export function saveSession(next: AuthSession) {
  loaded = true
  session = next
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Blocked storage: the session still works until the tab closes.
  }
  listeners.forEach((listener) => listener())
}

export function logout() {
  loaded = true
  session = null
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing stored that could outlive the in-memory session.
  }
  listeners.forEach((listener) => listener())
}

export function subscribeSession(listener: () => void) {
  load()
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
