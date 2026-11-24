import { expect, it, vi } from "vite-plus/test"

import { catalog, sampleProject } from "../studio/data"
import { buildEstimate } from "../studio/estimate"
import { parseFurnitureCatalog } from "../studio/furniture-catalog"
import { furnitureElevation } from "../studio/furniture-models"
import { findFreePlacement } from "../studio/furniture-motion"
import { sendCommand } from "../studio/project-api"
import { parseStoredProject } from "../studio/project-validation"
import { buildRoomModel } from "../studio/room-builder"
import { buildSpecification } from "../studio/specification"

import { mountedExamples } from "./catalog-fixtures"
import { orderCatalog, searchCatalog, type CatalogSort } from "./catalog-search"

// Extends the shared catalog in place so helpers that read it see the examples.
vi.mock("../studio/data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../studio/data")>()
  const { mountedExamples } = await import("./catalog-fixtures")
  actual.catalog.push(...mountedExamples)
  return actual
})

const project = {
  ...sampleProject,
  dimensions: { width: 6, depth: 5, height: 2.4 },
  room: undefined,
  furniture: [],
}

const mirror = {
  id: "mirror-1",
  catalogId: "mirror-oval",
  name: "타원 벽거울",
  category: "장식" as const,
  variantId: "charcoal",
  color: "#414344",
  x: 3,
  z: 0.8,
  rotation: 0,
}

it("validates optional dimensions, variant IDs and mount types", () => {
  const parse = (patch: object) =>
    parseFurnitureCatalog({
      version: 1,
      priceKind: "example",
      unit: "m",
      currency: "KRW",
      items: [{ ...catalog[0], ...patch }],
    })
  expect(() => parse({ height: 0 })).toThrow("양수")
  expect(() => parse({ placement: "roof" })).toThrow()
  const variant = { id: "light", name: "밝은색", color: "#FFFFFF" }
  expect(() => parse({ variants: [variant, variant] })).toThrow()
  expect(
    parse({ height: 1, placement: "wall", variants: [variant] })[0]
  ).toMatchObject({ height: 1, placement: "wall", variants: [variant] })
})

it("places a wall item flush with the nearest boundary facing into the room", () => {
  const north = findFreePlacement(project, mirror)
  expect(north).toMatchObject({ x: 3, rotation: 0 })
  expect(north?.z).toBeCloseTo(0.02, 5)
  const east = findFreePlacement(project, { ...mirror, x: 5.6, z: 2 })
  expect(east).toMatchObject({ z: 2, rotation: 90 })
  expect(east?.x).toBeCloseTo(5.98, 5)
})

it("preserves the chosen variant through project parsing", () => {
  expect(
    parseStoredProject({ ...project, furniture: [mirror] }).furniture
  ).toEqual([mirror])
})

it.each([
  ["침대", "bed-linen", "침대"],
  ["책상", "table-writing", "테이블"],
])(
  "places %s from a simple command and lists it on both documents",
  async (word, catalogId, category) => {
    const result = await sendCommand(project, `${word} 놓아줘`)
    expect(result.project.furniture[0]?.catalogId).toBe(catalogId)
    const entry = catalog.find((item) => item.id === catalogId)
    expect(buildEstimate(result.project).sections[0].lines[0]).toMatchObject({
      name: entry?.name,
      unitPrice: entry?.price,
    })
    expect(
      buildSpecification(result.project).furnitureSchedule[0]
    ).toMatchObject({
      catalogId,
      category,
      width: entry?.width,
      depth: entry?.depth,
    })
  }
)

it("combines search tokens across description and tags before filtering and sorting", () => {
  expect(
    orderCatalog(
      searchCatalog(catalog, "타원  미니멀"),
      "장식",
      "recommended"
    ).map((item) => item.id)
  ).toEqual(["mirror-oval"])
  const storage = catalog.filter((item) => item.category === "수납")
  const ids = (sort: CatalogSort) =>
    orderCatalog(catalog, "수납", sort).map((item) => item.id)
  expect(ids("price-low")).toEqual(
    storage.toSorted((a, b) => a.price - b.price).map((item) => item.id)
  )
  expect(ids("price-high")).toEqual(ids("price-low").toReversed())
  expect(ids("smallest")).toEqual(
    storage
      .toSorted((a, b) => a.width * a.depth - b.width * b.depth)
      .map((item) => item.id)
  )
  expect(ids("recommended")).toEqual(storage.map((item) => item.id))
})

it("snaps against the interior wall face and avoids its window", () => {
  const room = buildRoomModel({
    rooms: [{ id: "room", name: "방", x: 0, z: 0, width: 6, depth: 5 }],
    wallHeight: 2.4,
  })
  const wall = room.walls.find(({ a, b }) => a[1] === 0 && b[1] === 0)!
  const inside = findFreePlacement(
    {
      ...project,
      room: {
        ...room,
        openings: [
          {
            id: "window",
            wallId: wall.id,
            type: "window",
            from: 2,
            to: 4,
            bottom: 0.5,
            top: 2,
          },
        ],
      },
    },
    mirror,
    room.rooms[0]
  )
  expect(inside?.rotation).toBe(0)
  expect(inside?.z).toBeCloseTo(wall.thickness / 2 + 0.02, 5)
  expect(Math.abs(inside!.x - 3)).toBeGreaterThanOrEqual(1.27 - 1e-6)
})

it("centers a wall item at eye level and hangs a pendant from the ceiling", () => {
  const [wall, pendant] = mountedExamples
  expect(furnitureElevation(wall, 2.4) + wall.height! / 2).toBeCloseTo(1.5)
  expect(furnitureElevation(pendant, 2.6) + pendant.height!).toBeCloseTo(2.6)
})
