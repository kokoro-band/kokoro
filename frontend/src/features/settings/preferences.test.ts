import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  defaultPreferences,
  preferencesKey,
  readPreferences,
  updatePreferences,
} from "./preferences"

const values = new Map<string, string>()
beforeEach(() => {
  values.clear()
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
})
afterEach(() => vi.unstubAllGlobals())

describe("preferences", () => {
  it("starts from the defaults", () => {
    expect(readPreferences()).toEqual(defaultPreferences)
    expect(defaultPreferences).toEqual({
      displayName: "",
      startView: "auto",
      lengthUnit: "m",
      reduceMotion: false,
    })
  })

  it("persists partial updates and trims the display name", () => {
    updatePreferences({ displayName: "  민섭  ", lengthUnit: "ft-in" })
    expect(readPreferences()).toEqual({
      ...defaultPreferences,
      displayName: "민섭",
      lengthUnit: "ft-in",
    })
    expect(JSON.parse(values.get(preferencesKey)!).lengthUnit).toBe("ft-in")
  })

  it("drops unknown or malformed values field by field", () => {
    values.set(
      preferencesKey,
      JSON.stringify({
        displayName: 3,
        startView: "summary",
        lengthUnit: "mm",
        reduceMotion: "yes",
      })
    )
    expect(readPreferences()).toEqual({
      ...defaultPreferences,
      lengthUnit: "mm",
    })
    values.set(preferencesKey, "{")
    expect(readPreferences()).toEqual(defaultPreferences)
  })

  it("caps the display name length", () => {
    updatePreferences({ displayName: "가".repeat(40) })
    expect(readPreferences().displayName).toBe("가".repeat(20))
  })
})
