// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  flush,
  mount,
  stubStorage,
} from "@/features/home/components/projects-test-harness"

import { updates } from "../updates"
import { UpdatesPage } from "./UpdatesPage"

let view: ReturnType<typeof mount> | null = null
beforeEach(() => stubStorage())
afterEach(() => {
  view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

describe("UpdatesPage", () => {
  it("shows every entry newest first with its tags", async () => {
    view = mount(<UpdatesPage />)
    await flush()
    const titles = [...document.querySelectorAll("article h2")].map(
      (node) => node.textContent
    )
    expect(titles).toEqual(updates.map((entry) => entry.title))
    expect(view.text()).toContain("새 기능")
    expect(
      document.querySelector("article time")?.getAttribute("dateTime")
    ).toBe(updates[0].date)
  })
})
