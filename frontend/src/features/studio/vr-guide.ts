export type VrGuideMode = "headset" | "walk"

function storageKey(mode: VrGuideMode) {
  return `kokoro-vr-guide-seen-v1:${mode}`
}

export function hasSeenVrGuide(mode: VrGuideMode) {
  try {
    return localStorage.getItem(storageKey(mode)) === "true"
  } catch {
    return false
  }
}

export function rememberVrGuide(mode: VrGuideMode) {
  try {
    localStorage.setItem(storageKey(mode), "true")
  } catch {
    // The guide remains available when browser storage is restricted.
  }
}
