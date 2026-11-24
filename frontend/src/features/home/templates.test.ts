import { describe, expect, it } from "vite-plus/test"
import { catalog } from "@/features/studio/data"
import {
  footprint,
  insideRoom,
  placementIssues,
} from "@/features/studio/placement-issues"
import { transformFurniture, transformRoom } from "./plan-transform"
import { parseStoredProject } from "@/features/studio/project-validation"
import {
  designTemplates,
  searchTemplates,
  templateBudget,
  templateById,
  templateToProject,
} from "./templates"
import { emptyTemplateFilters, templateSpaces } from "./types"
import type { DesignTemplate } from "./types"

describe("home templates", () => {
  it("covers every space and includes the original GLB furniture", () => {
    expect(designTemplates.length).toBeGreaterThanOrEqual(12)
    expect(designTemplates.length).toBeLessThanOrEqual(16)
    expect(new Set(designTemplates.map(({ space }) => space))).toEqual(
      new Set(templateSpaces)
    )
    const templateIds = new Set(
      designTemplates.flatMap(({ furniture }) =>
        furniture.map(({ catalogId }) => catalogId)
      )
    )
    // The first eight entries are the original Kenney models.
    for (const { id } of catalog.slice(0, 8)) {
      expect(templateIds.has(id), id).toBe(true)
    }
  })

  it.each(designTemplates)(
    "keeps furniture inside the labeled rooms of $id",
    (template) => {
      const project = templateToProject(template, {
        id: "template-test",
        name: template.title,
      })
      expect(parseStoredProject(project).id).toBe(project.id)
      expect(placementIssues(project), template.id).toEqual([])
      for (const transform of [
        { mirrorX: true, mirrorZ: false },
        { mirrorX: false, mirrorZ: true },
        { mirrorX: true, mirrorZ: true },
      ]) {
        const room = transformRoom(template.room, transform)
        const furniture = transformFurniture(
          template.furniture,
          template.room,
          transform
        )
        expect(placementIssues({ ...project, room, furniture })).toEqual([])
      }
      expect(project.furniture.length, template.id).toBeGreaterThan(0)
      for (const item of project.furniture) {
        const box = footprint(item)
        expect(
          box &&
            template.room.rooms.some(({ polygon }) => insideRoom(polygon, box)),
          template.id
        ).toBe(true)
      }
    }
  )

  it("uses fresh IDs and cloned geometry for saved projects", () => {
    const template = designTemplates[0]
    const first = templateToProject(template, {
      id: "first",
      name: "첫 프로젝트",
    })
    const second = templateToProject(template, {
      id: "second",
      name: "둘째 프로젝트",
    })
    expect(parseStoredProject(first).room).toMatchObject({
      rooms: template.room.rooms,
    })
    expect(first.room?.walls[0]).not.toBe(template.room.walls[0])
    expect(first.furniture[0].id).toMatch(/^[0-9a-f-]{36}$/)
    expect(first.furniture[0].id).not.toBe(second.furniture[0].id)
    expect(first.floorPlan.status).toBe("EMPTY")
    expect(first.dimensions).toEqual({
      ...template.room.bounds,
      height: template.room.wallHeight,
    })
    expect(templateById(template.id)).toBe(template)
    expect(templateById("unknown")).toBeUndefined()
    expect(templateBudget(template)).toBe(
      template.furniture.reduce(
        (sum, item) =>
          sum + catalog.find(({ id }) => id === item.catalogId)!.price,
        0
      )
    )
  })

  it("requires every search token, ORs choices in each group and ANDs the groups", () => {
    expect(designTemplates.length).toBeGreaterThan(0)
    const template = designTemplates[0]
    const options = {
      query: "  LiGhT   신혼부부  ",
      filters: {
        ...emptyTemplateFilters,
        styles: ["빈티지", "미니멀"],
        propertyTypes: ["아파트"],
        roomCounts: ["3개"],
      },
      space: "거실",
      sort: "recommended",
    } as const
    const a: DesignTemplate = {
      ...template,
      id: "a",
      space: "거실",
      title: "Light",
      styles: ["미니멀"],
      households: ["신혼부부"],
      propertyType: "아파트",
      roomCount: "3개",
    }
    const b: DesignTemplate = { ...a, id: "b", styles: ["빈티지"] }
    expect(
      searchTemplates(
        [
          a,
          b,
          { ...a, id: "c", households: [] },
          { ...a, id: "d", roomCount: "2개" },
        ],
        {
          ...options,
          filters: {
            ...options.filters,
            styles: [...options.filters.styles],
            propertyTypes: [...options.filters.propertyTypes],
            roomCounts: [...options.filters.roomCounts],
          },
        }
      )
    ).toEqual([a, b])
  })

  it("sorts by the requested signal without changing the input order", () => {
    expect(designTemplates.length).toBeGreaterThan(0)
    const a = {
      ...designTemplates[0],
      id: "a",
      popularity: 12,
      publishedAt: "2026-01-01",
    }
    const b = { ...a, id: "b", popularity: 12, publishedAt: "2026-02-01" }
    const c = {
      ...a,
      id: "c",
      popularity: 2,
      publishedAt: "2026-03-01",
      furniture: [],
    }
    const input = [a, b, c]
    const options = {
      query: "",
      filters: emptyTemplateFilters,
      space: "전체",
    } as const
    expect(searchTemplates(input, { ...options, sort: "recommended" })).toEqual(
      [b, a, c]
    )
    expect(searchTemplates(input, { ...options, sort: "newest" })).toEqual([
      c,
      b,
      a,
    ])
    expect(searchTemplates(input, { ...options, sort: "popular" })).toEqual([
      a,
      b,
      c,
    ])
    expect(searchTemplates(input, { ...options, sort: "budget-asc" })).toEqual([
      c,
      a,
      b,
    ])
    expect(input).toEqual([a, b, c])
  })
})
