import { describe, expect, it } from "vite-plus/test"

import { statsLine } from "./project-labels"
import type { ProjectSummary } from "../types"

function summary(stats: Partial<ProjectSummary["stats"]>) {
  return {
    id: "p",
    name: "집",
    updatedAt: "2026-11-18T00:00:00.000Z",
    furniture: [],
    meta: {
      id: "p",
      createdAt: "2026-11-18T00:00:00.000Z",
      openedAt: null,
      bookmarked: false,
      folderId: null,
      trashedAt: null,
      origin: { kind: "blank" },
    },
    stats: {
      areaSquareMeters: 66.1,
      areaPyeong: 20,
      roomCount: 4,
      furnitureCount: 3,
      estimatedCost: 0,
      floorCount: 1,
      ...stats,
    },
  } satisfies ProjectSummary
}

describe("project stats line", () => {
  it("leaves the floor count out of single-floor projects", () => {
    expect(statsLine(summary({}))).toBe("20.0평 · 공간 4개 · 가구 3개")
  })

  it("names the floor count when a project has several floors", () => {
    expect(statsLine(summary({ floorCount: 2 }))).toBe(
      "2개 층 · 20.0평 · 공간 4개 · 가구 3개"
    )
  })
})
