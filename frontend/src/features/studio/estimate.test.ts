import { afterEach, describe, expect, it } from "vite-plus/test"

import { catalog, sampleProject } from "./data"
import {
  buildEstimate,
  estimateSectionId,
  registerEstimateContributor,
} from "./estimate"
import { buildRoomModel } from "./room-builder"
import type { Furniture, Project } from "./types"

const unregister: (() => void)[] = []
afterEach(() => {
  for (const off of unregister.splice(0)) off()
})

function price(id: string) {
  const entry = catalog.find((item) => item.id === id)
  if (!entry) throw new Error(`catalog ${id} missing`)
  return entry.price
}

function piece(id: string, catalogId: string, x: number, z: number) {
  const entry = catalog.find((item) => item.id === catalogId)
  if (!entry) throw new Error(`catalog ${catalogId} missing`)
  return {
    id,
    catalogId,
    name: entry.name,
    category: entry.category,
    x,
    z,
    rotation: 0,
    color: entry.color,
  } satisfies Furniture
}

function twoRoomProject(furniture: Furniture[]): Project {
  return {
    ...sampleProject,
    dimensions: { width: 8, depth: 4, height: 2.4 },
    room: buildRoomModel({
      rooms: [
        { id: "living", name: "거실", x: 0, z: 0, width: 4, depth: 4 },
        { id: "bed", name: "침실", x: 4, z: 0, width: 4, depth: 4 },
      ],
      wallHeight: 2.4,
    }),
    furniture,
  }
}

describe("buildEstimate", () => {
  it("groups identical catalog items in one room into a single line with quantity", () => {
    const project = twoRoomProject([
      piece("c1", "chair-shell", 1, 1),
      piece("c2", "chair-shell", 2, 1),
      piece("c3", "chair-shell", 3, 1),
      piece("t1", "table-oak", 2, 2),
    ])
    const estimate = buildEstimate(project)
    expect(estimate.sections).toHaveLength(1)
    const [living] = estimate.sections
    expect(living.title).toBe("거실")
    expect(living.lines.map((line) => [line.name, line.quantity])).toEqual([
      ["셸 체어", 3],
      ["오크 테이블", 1],
    ])
    const chairs = living.lines[0]
    expect(chairs).toMatchObject({
      kind: "furniture",
      unit: "개",
      unitPrice: price("chair-shell"),
      amount: price("chair-shell") * 3,
    })
    expect(living.subtotal).toBe(price("chair-shell") * 3 + price("table-oak"))
  })

  it("formats product size as width × depth in meters", () => {
    const estimate = buildEstimate(
      twoRoomProject([piece("s1", "sofa-cloud", 2, 2)])
    )
    expect(estimate.sections[0].lines[0].spec).toBe("2.2 × 0.92 m")
  })

  it("keeps the same item in different rooms on separate lines", () => {
    const estimate = buildEstimate(
      twoRoomProject([
        piece("c1", "chair-shell", 1, 1),
        piece("c2", "chair-shell", 6, 1),
      ])
    )
    expect(estimate.sections.map((section) => section.title)).toEqual([
      "거실",
      "침실",
    ])
    expect(
      estimate.sections.map((section) => section.lines[0].quantity)
    ).toEqual([1, 1])
  })

  it("collects furniture outside every room in a 방 밖 section placed last", () => {
    const estimate = buildEstimate(
      twoRoomProject([
        piece("p1", "plant-olive", 9, 9),
        piece("c1", "chair-shell", 1, 1),
      ])
    )
    expect(estimate.sections.map((section) => section.title)).toEqual([
      "거실",
      "방 밖",
    ])
    expect(estimate.sections[1].id).toBe(estimateSectionId(-1))
  })

  it("treats a project without a room model as one 방 밖 section", () => {
    const estimate = buildEstimate({
      ...sampleProject,
      room: undefined,
    })
    expect(estimate.sections).toHaveLength(1)
    expect(estimate.sections[0].title).toBe("방 밖")
    expect(estimate.furnitureTotal).toBe(
      sampleProject.furniture.reduce(
        (sum, item) => sum + price(item.catalogId),
        0
      )
    )
  })

  it("prices unknown catalog items at zero instead of failing", () => {
    const estimate = buildEstimate(
      twoRoomProject([
        { ...piece("x", "chair-shell", 1, 1), catalogId: "gone" },
      ])
    )
    expect(estimate.sections[0].lines[0]).toMatchObject({
      name: "셸 체어",
      spec: "",
      unitPrice: 0,
      amount: 0,
    })
  })

  it("returns empty sections and zero totals when nothing is placed", () => {
    const estimate = buildEstimate(twoRoomProject([]))
    expect(estimate.sections).toEqual([])
    expect(estimate).toMatchObject({ subtotal: 0, vat: 0, total: 0 })
  })

  it("adds VAT at 10% rounded to the won only when asked", () => {
    const project = twoRoomProject([piece("c1", "chair-shell", 1, 1)])
    registerUnregister(
      registerEstimateContributor("odd", () => [
        {
          id: "odd",
          sectionId: estimateSectionId(0),
          kind: "other",
          name: "끝전",
          spec: "",
          quantity: 1,
          unit: "개",
          unitPrice: 5,
        },
      ])
    )
    const subtotal = price("chair-shell") + 5
    const without = buildEstimate(project)
    expect(without).toMatchObject({ subtotal, vat: 0, total: subtotal })
    const withVat = buildEstimate(project, { includeVat: true })
    expect(withVat.vat).toBe(Math.round(subtotal * 0.1))
    expect(Number.isInteger(withVat.vat)).toBe(true)
    expect(withVat.total).toBe(subtotal + withVat.vat)
  })

  it("stamps generatedAt from the given clock", () => {
    const now = new Date("2026-11-18T09:30:00.000Z")
    expect(buildEstimate(sampleProject, { now }).generatedAt).toBe(
      now.toISOString()
    )
  })

  it("groups the sample house by room with one line per product", () => {
    const estimate = buildEstimate(sampleProject)
    expect(estimate.sections.map((section) => section.title)).toContain("거실")
    expect(estimate.sections.flatMap((section) => section.lines)).toHaveLength(
      new Set(sampleProject.furniture.map((item) => item.catalogId)).size
    )
    expect(estimate.finishTotal).toBe(0)
  })
})

function registerUnregister(off: () => void) {
  unregister.push(off)
}

describe("registerEstimateContributor", () => {
  it("merges contributed finish lines into the matching room section", () => {
    const project = twoRoomProject([piece("c1", "chair-shell", 1, 1)])
    registerUnregister(
      registerEstimateContributor("finishes", (input) =>
        (input.room?.rooms ?? []).map((room, index) => ({
          id: `floor-${index}`,
          sectionId: estimateSectionId(index),
          kind: "finish" as const,
          name: `${room.name} 바닥 마감`,
          spec: "오크 강마루",
          quantity: 16,
          unit: "㎡" as const,
          unitPrice: 42_500,
        }))
      )
    )
    const estimate = buildEstimate(project)
    expect(estimate.sections.map((section) => section.title)).toEqual([
      "거실",
      "침실",
    ])
    const living = estimate.sections[0]
    expect(living.lines.map((line) => line.kind)).toEqual([
      "furniture",
      "finish",
    ])
    expect(living.lines[1]).toMatchObject({ amount: 680_000, unit: "㎡" })
    expect(living.subtotal).toBe(price("chair-shell") + 680_000)
    expect(estimate.finishTotal).toBe(680_000 * 2)
    expect(estimate.furnitureTotal).toBe(price("chair-shell"))
    expect(estimate.subtotal).toBe(price("chair-shell") + 680_000 * 2)
  })

  it("rounds fractional ㎡ amounts to the won", () => {
    registerUnregister(
      registerEstimateContributor("finishes", () => [
        {
          id: "wall",
          kind: "finish",
          name: "벽지",
          spec: "",
          quantity: 12.345,
          unit: "㎡",
          unitPrice: 9_999,
        },
      ])
    )
    const line = buildEstimate(twoRoomProject([])).sections[0].lines[0]
    expect(line.amount).toBe(Math.round(12.345 * 9_999))
  })

  it("accepts whole sections and puts lines without a section in 공통", () => {
    registerUnregister(
      registerEstimateContributor("labor", () => [
        {
          id: "labor",
          title: "시공",
          lines: [
            {
              id: "demolition",
              kind: "other",
              name: "철거",
              spec: "",
              quantity: 1,
              unit: "개",
              unitPrice: 300_000,
            },
          ],
        },
      ])
    )
    registerUnregister(
      registerEstimateContributor("misc", () => [
        {
          id: "cleaning",
          kind: "other",
          name: "입주 청소",
          spec: "",
          quantity: 1,
          unit: "개",
          unitPrice: 200_000,
        },
      ])
    )
    const estimate = buildEstimate(
      twoRoomProject([piece("c1", "chair-shell", 1, 1)])
    )
    expect(estimate.sections.map((section) => section.title)).toEqual([
      "거실",
      "시공",
      "공통",
    ])
    expect(estimate.subtotal).toBe(price("chair-shell") + 500_000)
  })

  it("replaces a contributor registered again with the same id and stops after unregistering", () => {
    const line = (unitPrice: number) => [
      {
        id: "x",
        kind: "other" as const,
        name: "기타",
        spec: "",
        quantity: 1,
        unit: "개" as const,
        unitPrice,
      },
    ]
    const first = registerEstimateContributor("same", () => line(100))
    registerUnregister(registerEstimateContributor("same", () => line(200)))
    expect(buildEstimate(twoRoomProject([])).subtotal).toBe(200)
    first()
    expect(buildEstimate(twoRoomProject([])).subtotal).toBe(200)
    for (const off of unregister.splice(0)) off()
    expect(buildEstimate(twoRoomProject([])).subtotal).toBe(0)
  })

  it("skips a contributor that throws so the estimate still renders", () => {
    registerUnregister(
      registerEstimateContributor("broken", () => {
        throw new Error("boom")
      })
    )
    expect(
      buildEstimate(twoRoomProject([piece("c1", "chair-shell", 1, 1)])).subtotal
    ).toBe(price("chair-shell"))
  })
})
