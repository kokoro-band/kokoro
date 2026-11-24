import { describe, expect, it } from "vite-plus/test"

import { parseRoute, routeHref } from "./hash-route"

describe("hash routes", () => {
  it.each([
    ["", { name: "home" }],
    ["#", { name: "home" }],
    ["#/", { name: "home" }],
    ["#workspace", { name: "home" }],
    ["#/projects", { name: "projects", scope: "all", folderId: null }],
    [
      "#/projects/bookmarks",
      { name: "projects", scope: "bookmarks", folderId: null },
    ],
    ["#/projects/trash", { name: "projects", scope: "trash", folderId: null }],
    [
      "#/projects/folders/f-1",
      { name: "projects", scope: "folder", folderId: "f-1" },
    ],
    ["#/templates", { name: "templates", templateId: null }],
    [
      "#/templates/minimal-living",
      { name: "templates", templateId: "minimal-living" },
    ],
    ["#/new", { name: "home", create: "chooser" }],
    ["#/new/plan", { name: "home", create: "plan" }],
    ["#/new/ai", { name: "home", create: "ai" }],
    ["#/project/abc_1", { name: "project", projectId: "abc_1" }],
    ["#/gallery", { name: "gallery" }],
    ["#/guide", { name: "guide", sectionId: null }],
    ["#/guide/shortcuts", { name: "guide", sectionId: "shortcuts" }],
    ["#/updates", { name: "updates" }],
    ["#/settings", { name: "settings" }],
    ["#/assistant", { name: "assistant", tab: "general" }],
    ["#/assistant/expert", { name: "assistant", tab: "expert" }],
  ])("reads %s", (hash, route) => {
    expect(parseRoute(hash)).toEqual(route)
  })

  it.each([
    "#/project/../x",
    "#/project/",
    "#/projects/folders/__proto__",
    "#/nope",
    "#/guide/__proto__",
    "#/guide/a/b",
    "#/updates/x",
    "#/settings/x",
    "#/assistant/other",
    "#/assistant/expert/x",
    "#/requests",
    "#/requests/r-1",
  ])("falls back to home for an unknown or unsafe route %s", (hash) => {
    expect(parseRoute(hash)).toEqual({ name: "home" })
  })

  it("round-trips every route through its link", () => {
    const routes = [
      { name: "home" },
      { name: "home", create: "plan" },
      { name: "projects", scope: "trash", folderId: null },
      { name: "projects", scope: "folder", folderId: "f-2" },
      { name: "templates", templateId: "t-1" },
      { name: "project", projectId: "p-9" },
      { name: "guide", sectionId: null },
      { name: "guide", sectionId: "ai-layout" },
      { name: "updates" },
      { name: "settings" },
      { name: "assistant", tab: "general" },
      { name: "assistant", tab: "expert" },
    ] as const
    for (const route of routes)
      expect(parseRoute(routeHref(route))).toEqual(route)
  })

  it("decodes percent-encoded ids", () => {
    expect(parseRoute("#/project/a%2Db")).toEqual({
      name: "project",
      projectId: "a-b",
    })
  })
})
