import { useEffect, useSyncExternalStore } from "react"

import { isLengthUnit } from "./units"

export const preferencesKey = "kokoro-settings-v1"
export const maxDisplayNameLength = 20

export const startViews = ["auto", "structure", "arrange"] as const
export type StartView = (typeof startViews)[number]

export const defaultPreferences = {
  displayName: "",
  startView: "auto" as StartView,
  lengthUnit: "m" as ReturnType<typeof parseUnit>,
  reduceMotion: false,
}

export type Preferences = typeof defaultPreferences

function parseUnit(value: unknown) {
  return isLengthUnit(value) ? value : "m"
}

function cleanName(value: string) {
  const graphemes = new Intl.Segmenter("ko", { granularity: "grapheme" })
  return Array.from(graphemes.segment(value.trim()), (part) => part.segment)
    .slice(0, maxDisplayNameLength)
    .join("")
}

function parse(raw: string | null): Preferences {
  if (raw === null) return defaultPreferences
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return defaultPreferences
  }
  if (!value || typeof value !== "object") return defaultPreferences
  const stored = value as Record<string, unknown>
  return {
    displayName:
      typeof stored.displayName === "string"
        ? cleanName(stored.displayName)
        : "",
    startView: startViews.find((view) => view === stored.startView) ?? "auto",
    lengthUnit: parseUnit(stored.lengthUnit),
    reduceMotion: stored.reduceMotion === true,
  }
}

const listeners = new Set<() => void>()
let cachedRaw: string | null | undefined
let cached = defaultPreferences

function readRaw() {
  try {
    return localStorage.getItem(preferencesKey)
  } catch {
    return null
  }
}

export function readPreferences() {
  const raw = readRaw()
  if (raw !== cachedRaw) {
    cachedRaw = raw
    cached = parse(raw)
  }
  return cached
}

export function updatePreferences(change: Partial<Preferences>) {
  const next = {
    ...readPreferences(),
    ...change,
    ...(change.displayName === undefined
      ? {}
      : { displayName: cleanName(change.displayName) }),
  }
  let saved = true
  try {
    localStorage.setItem(preferencesKey, JSON.stringify(next))
  } catch {
    saved = false
  }
  listeners.forEach((listener) => listener())
  return saved
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === preferencesKey) listener()
  }
  const hasWindow = typeof window !== "undefined"
  if (hasWindow) window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    if (hasWindow) window.removeEventListener("storage", onStorage)
  }
}

export function usePreferences() {
  return useSyncExternalStore(
    subscribe,
    readPreferences,
    () => defaultPreferences
  )
}

export function useDisplayName() {
  return usePreferences().displayName
}

export function useLengthUnit() {
  return usePreferences().lengthUnit
}

export function useStartView() {
  return usePreferences().startView
}

export function useReduceMotion() {
  return usePreferences().reduceMotion
}

export function prefersLessMotion() {
  if (readPreferences().reduceMotion) return true
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
  } catch {
    return false
  }
}

export function useApplyMotionPreference() {
  const reduceMotion = useReduceMotion()
  useEffect(
    function markDocument() {
      document.documentElement.toggleAttribute(
        "data-reduce-motion",
        reduceMotion
      )
    },
    [reduceMotion]
  )
}
