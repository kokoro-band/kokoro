import { describe, expect, it } from "vite-plus/test"

import {
  shortcutCombos,
  shortcutSections,
  shortcuts,
  shortcutText,
  type ShortcutId,
} from "./shortcuts"

describe("shortcuts", () => {
  it("shows the platform modifier for mod", () => {
    expect(shortcutText("redo", true)).toBe("⌘⇧Z")
    expect(shortcutText("redo", false)).toBe("Ctrl+Shift+Z")
    expect(shortcutCombos("redo", false)).toEqual([
      ["Ctrl", "Shift", "Z"],
      ["Ctrl", "Y"],
    ])
  })

  it("shows the typed character for shifted symbol keys", () => {
    expect(shortcutText("guide", false)).toBe("?")
    expect(shortcutText("focusAssistant", false)).toBe("/")
    expect(shortcutCombos("nudgeFar", true)).toEqual([
      ["⇧", "↑", "↓", "←", "→"],
    ])
  })

  it("does not bind the same keys twice in one screen", () => {
    const seen = new Map<string, ShortcutId>()
    for (const [id, shortcut] of Object.entries(shortcuts)) {
      for (const combo of shortcut.keys) {
        // 어디서나 쓰는 키는 구조와 배치 화면의 키와도 겹치면 안 됩니다.
        const groups =
          shortcut.group === "app" ? ["structure", "arrange"] : [shortcut.group]
        for (const group of groups) {
          const key = `${group}:${combo}`
          expect(seen.get(key), `${id} ${combo}`).toBeUndefined()
          seen.set(key, id as ShortcutId)
        }
      }
    }
  })

  it("names every key in the guide instead of showing raw key codes", () => {
    for (const apple of [true, false])
      for (const id of Object.keys(shortcuts) as ShortcutId[])
        for (const key of shortcutCombos(id, apple).flat())
          expect(key, `${id} ${key}`).not.toMatch(/^[A-Z]{4,}$/)
    expect(shortcutCombos("zoomOut", false)).toEqual([["−"]])
  })

  it("splits the long arrange list into short sections", () => {
    const sections = shortcutSections("arrange")
    expect(sections.length).toBeGreaterThan(1)
    for (const section of sections) {
      expect(section.label).toBeTruthy()
      expect(section.ids.length).toBeLessThanOrEqual(12)
    }
    const listed = sections.flatMap((section) => section.ids).sort()
    const arrange = (Object.keys(shortcuts) as ShortcutId[])
      .filter((id) => shortcuts[id].group === "arrange")
      .sort()
    expect(listed).toEqual(arrange)
    expect(shortcutSections("app")).toEqual([
      {
        label: null,
        ids: (Object.keys(shortcuts) as ShortcutId[]).filter(
          (id) => shortcuts[id].group === "app"
        ),
      },
    ])
  })

  it("folds the room and furniture panel with backslash", () => {
    expect(shortcuts.toggleNavigator).toMatchObject({
      keys: ["backslash"],
      group: "arrange",
    })
    expect(shortcutText("toggleNavigator", false)).toBe("\\")
  })
})
