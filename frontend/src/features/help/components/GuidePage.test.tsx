// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  mount,
  stubStorage,
} from "@/features/home/components/projects-test-harness"
import { shortcuts } from "@/features/studio/shortcuts"

import { guideSections } from "../guide-sections"
import { GuidePage } from "./GuidePage"

let view: ReturnType<typeof mount> | null = null
const scrollIntoView = vi.fn()
beforeEach(() => {
  stubStorage()
  scrollIntoView.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
})
afterEach(() => {
  view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

function sectionIds() {
  return [
    ...document.querySelectorAll<HTMLElement>("section.guide-section"),
  ].map((section) => section.id)
}

function tocLinks() {
  return [
    ...document.querySelectorAll<HTMLAnchorElement>("nav.guide-toc a"),
  ].map((link) => link.getAttribute("href"))
}

describe("GuidePage", () => {
  it("lists every section in the table of contents with a deep link", () => {
    view = mount(<GuidePage sectionId={null} />)
    expect(sectionIds()).toEqual(
      guideSections.map((section) => `guide-${section.id}`)
    )
    expect(tocLinks()).toEqual(
      guideSections.map((section) => `#/guide/${section.id}`)
    )
    for (const id of [
      "home",
      "start",
      "structure",
      "arrange",
      "views",
      "ai-layout",
      "summary",
      "renders",
      "finishes",
      "saving",
      "shortcuts",
      "troubleshooting",
    ])
      expect(
        guideSections.some((section) => section.id === id),
        id
      ).toBe(true)
  })

  it("filters sections and the table of contents by the search text", async () => {
    view = mount(<GuidePage sectionId={null} />)
    await view.type("가이드 검색", "ollama")
    expect(sectionIds()).toEqual(["guide-ai-layout"])
    expect(tocLinks()).toEqual(["#/guide/ai-layout"])

    await view.type("가이드 검색", "실행 취소")
    expect(sectionIds()).toContain("guide-shortcuts")

    await view.type("가이드 검색", "없는단어없는단어")
    expect(sectionIds()).toEqual([])
    expect(view.text()).toContain("찾는 내용이 없어요")
  })

  it("renders the shortcut list from shortcuts.ts", () => {
    view = mount(<GuidePage sectionId="shortcuts" />)
    const section = document.getElementById("guide-shortcuts")!
    for (const shortcut of Object.values(shortcuts))
      expect(section.textContent).toContain(shortcut.label)
    expect(section.querySelectorAll("kbd").length).toBeGreaterThan(
      Object.keys(shortcuts).length
    )
  })

  it("scrolls to and focuses the linked section", () => {
    view = mount(<GuidePage sectionId="troubleshooting" />)
    const section = document.getElementById("guide-troubleshooting")!
    expect(scrollIntoView).toHaveBeenCalled()
    expect(document.activeElement).toBe(section)
    expect(
      document
        .querySelector('nav.guide-toc a[href="#/guide/troubleshooting"]')
        ?.getAttribute("aria-current")
    ).toBe("location")
  })

  it("links sections to the screen they describe", () => {
    view = mount(<GuidePage sectionId={null} />)
    const open = (id: string) =>
      [
        ...document
          .getElementById(`guide-${id}`)!
          .querySelectorAll<HTMLAnchorElement>("a"),
      ].map((link) => [link.textContent, link.getAttribute("href")])
    expect(open("home")).toContainEqual(["이 화면 열기", "#/"])
    expect(open("start")).toContainEqual(["이 화면 열기", "#/new"])
    expect(open("troubleshooting")).toContainEqual(["설정 열기", "#/settings"])
    act(() => {})
  })
})
