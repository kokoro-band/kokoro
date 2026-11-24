import { useSyncExternalStore } from "react"

export type CreateFlow = "chooser" | "plan" | "ai"
export type AssistantTab = "general" | "expert"
export type ProjectScope = "all" | "bookmarks" | "trash" | "folder"

export type Route =
  | { name: "home"; create?: CreateFlow }
  | { name: "projects"; scope: ProjectScope; folderId: string | null }
  | { name: "templates"; templateId: string | null }
  | { name: "project"; projectId: string }
  | { name: "guide"; sectionId: string | null }
  | { name: "updates" }
  | { name: "settings" }
  | { name: "gallery" }
  | { name: "assistant"; tab: AssistantTab }

const idPattern = /^[A-Za-z0-9_-]{1,64}$/
const reservedIds = new Set(["__proto__", "constructor", "prototype"])

function safeId(value: string | undefined) {
  if (value === undefined) return null
  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return null
  }
  return idPattern.test(decoded) && !reservedIds.has(decoded) ? decoded : null
}

/** Hash routing keeps static hosting such as GitHub Pages working without rewrites. */
export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "")
  if (!path.startsWith("/")) return { name: "home" }
  const [first, second, third, ...rest] = path.slice(1).split("/")
  const home: Route = { name: "home" }
  if (rest.length) return home
  switch (first) {
    case "":
      return home
    case "new":
      if (third !== undefined) return home
      if (second === undefined) return { name: "home", create: "chooser" }
      if (second === "plan" || second === "ai")
        return { name: "home", create: second }
      return home
    case "projects":
      if (second === undefined && third === undefined)
        return { name: "projects", scope: "all", folderId: null }
      if ((second === "bookmarks" || second === "trash") && third === undefined)
        return { name: "projects", scope: second, folderId: null }
      if (second === "folders") {
        const folderId = safeId(third)
        return folderId ? { name: "projects", scope: "folder", folderId } : home
      }
      return home
    case "templates": {
      if (third !== undefined) return home
      if (second === undefined) return { name: "templates", templateId: null }
      const templateId = safeId(second)
      return templateId ? { name: "templates", templateId } : home
    }
    case "project": {
      const projectId = third === undefined ? safeId(second) : null
      return projectId ? { name: "project", projectId } : home
    }
    case "guide": {
      if (third !== undefined) return home
      if (second === undefined) return { name: "guide", sectionId: null }
      const sectionId = safeId(second)
      return sectionId ? { name: "guide", sectionId } : home
    }
    case "assistant":
      if (third !== undefined) return home
      if (second === undefined) return { name: "assistant", tab: "general" }
      return second === "expert" ? { name: "assistant", tab: "expert" } : home
    case "updates":
    case "settings":
    case "gallery":
      return second === undefined ? { name: first } : home
    default:
      return home
  }
}

export function routeHref(route: Route) {
  switch (route.name) {
    case "home":
      return route.create === undefined
        ? "#/"
        : route.create === "chooser"
          ? "#/new"
          : `#/new/${route.create}`
    case "projects":
      if (route.scope === "folder" && route.folderId)
        return `#/projects/folders/${encodeURIComponent(route.folderId)}`
      return route.scope === "all" || route.scope === "folder"
        ? "#/projects"
        : `#/projects/${route.scope}`
    case "templates":
      return route.templateId
        ? `#/templates/${encodeURIComponent(route.templateId)}`
        : "#/templates"
    case "project":
      return `#/project/${encodeURIComponent(route.projectId)}`
    case "guide":
      return route.sectionId
        ? `#/guide/${encodeURIComponent(route.sectionId)}`
        : "#/guide"
    case "assistant":
      return route.tab === "expert" ? "#/assistant/expert" : "#/assistant"
    case "updates":
    case "settings":
    case "gallery":
      return `#/${route.name}`
  }
}

export function navigate(
  route: Route,
  options: { replace?: boolean; approved?: boolean } = {}
) {
  const href = routeHref(route)
  // The caller already asked the leave guard, so it is not asked again.
  if (options.approved) approvedHash = href
  if (options.replace) {
    history.replaceState(history.state, "", href)
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  } else if (window.location.hash !== href) {
    window.location.hash = href
  }
}

// One listener asks the leave guard before any subscriber sees a new hash.
// With separate listeners, React can re-render between them and unmount the
// editor before its own check runs.
// Each entry carries its position so a refused Back or Forward is undone with
// `history.go` instead of overwriting the entry the user was heading to.
const subscribers = new Set<() => void>()
let leaveGuard: ((nextHash: string) => boolean) | null = null
let approvedHash: string | null = null
let publishedHash = ""
let publishedIndex = 0
let restoring = false
const indexKey = "kokoroRouteIndex"

function entryIndex() {
  const state: unknown = history.state
  const index =
    state && typeof state === "object"
      ? (state as Record<string, unknown>)[indexKey]
      : undefined
  return typeof index === "number" ? index : null
}

function markEntry(index: number, hash?: string) {
  const state: unknown = history.state
  history.replaceState(
    { ...(state && typeof state === "object" ? state : {}), [indexKey]: index },
    "",
    hash
  )
}

function onHashChange() {
  const next = window.location.hash
  if (restoring) {
    restoring = false
    if (next === publishedHash) return
  }
  if (next === publishedHash) return
  const index = entryIndex()
  const approved = next === approvedHash
  approvedHash = null
  if (!approved && leaveGuard && !leaveGuard(next)) {
    if (index !== null && index !== publishedIndex) {
      restoring = true
      history.go(publishedIndex - index)
    } else {
      // A new or replaced entry: turn it back into the page that stays open.
      if (index === null) publishedIndex += 1
      markEntry(publishedIndex, publishedHash || "#")
    }
    return
  }
  publishedHash = next
  if (index === null) markEntry((publishedIndex += 1))
  else publishedIndex = index
  for (const notify of subscribers) notify()
}

// Back and Forward between entries with the same hash fire no hashchange, so
// the position is followed here.
function onPopState() {
  if (window.location.hash === publishedHash)
    publishedIndex = entryIndex() ?? publishedIndex
}

// In-app hash links ask the guard before the browser writes a history entry.
function onLinkClick(event: MouseEvent) {
  if (
    !leaveGuard ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    !(event.target instanceof Element)
  )
    return
  const link = event.target.closest("a")
  const href = link?.getAttribute("href")
  if (!link || !href?.startsWith("#") || link.target) return
  if (href === publishedHash || (href === "#" && !publishedHash)) return
  if (leaveGuard(href)) approvedHash = href
  else event.preventDefault()
}

export function subscribeRoute(onChange: () => void) {
  if (!subscribers.size) {
    publishedHash = window.location.hash
    publishedIndex = entryIndex() ?? 0
    if (entryIndex() === null) markEntry(publishedIndex)
    window.addEventListener("hashchange", onHashChange)
    window.addEventListener("popstate", onPopState)
    document.addEventListener("click", onLinkClick, true)
  }
  subscribers.add(onChange)
  return () => {
    subscribers.delete(onChange)
    if (subscribers.size) return
    window.removeEventListener("hashchange", onHashChange)
    window.removeEventListener("popstate", onPopState)
    document.removeEventListener("click", onLinkClick, true)
  }
}

/**
 * Replaces the route before the next screen reads it, for example when another
 * account signs in. Screens still subscribed are about to unmount.
 */
export function replaceRouteBeforeRender(route: Route) {
  const href = routeHref(route)
  history.replaceState(history.state, "", href)
  if (subscribers.size) publishedHash = href
}

/** Asks the leave guard ahead of a navigation the app starts itself. */
export function canLeaveTo(route: Route) {
  return !leaveGuard || leaveGuard(routeHref(route))
}

/** Lets one screen refuse a route change, such as leaving unsaved edits. */
export function guardLeaving(guard: (nextHash: string) => boolean) {
  leaveGuard = guard
  return () => {
    if (leaveGuard === guard) leaveGuard = null
  }
}

function readHash() {
  return subscribers.size ? publishedHash : window.location.hash
}

export function useHashRoute() {
  const hash = useSyncExternalStore(subscribeRoute, readHash, () => "")
  return parseRoute(hash)
}
