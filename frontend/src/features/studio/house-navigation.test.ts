import { describe, expect, it } from "vite-plus/test"

import { sampleProject } from "./data"
import {
  footprint,
  insideRoom,
  overlaps,
  placementIssues,
} from "./placement-issues"
import {
  containsPoint,
  projectTotal,
  roomCenter,
  roomForFurniture,
} from "./house-navigation"

describe("house navigation", () => {
  it("places the sample furniture in its rooms and totals its catalog prices", () => {
    const rooms = sampleProject.room!.rooms
    expect(
      sampleProject.furniture.map(
        (item) => rooms[roomForFurniture(rooms, item)]?.name
      )
    ).toEqual([
      "거실",
      "거실",
      "거실",
      "거실",
      "안방",
      "주방 · 식당",
      "주방 · 식당",
      "방1",
      "화장실",
      "다용도실",
      "주방 · 식당",
      "화장실",
      "거실",
    ])
    expect(projectTotal(sampleProject)).toBe(4_863_000)
  })

  it("sets the living room table above the rug with room around both doorways", () => {
    const furniture = sampleProject.furniture
    const rugs = furniture.filter((item) => item.catalogId === "rug-stripe")
    expect(rugs).toHaveLength(1)
    const table = footprint(
      furniture.find((item) => item.catalogId === "table-oak")!
    )!
    const rug = footprint(rugs[0])!
    expect(overlaps(table, rug)).toBe(true)
    const rugEdges = [
      rug.center[0] - rug.depth,
      rug.center[0] + rug.depth,
      rug.center[1] - rug.width,
      rug.center[1] + rug.width,
    ]
    expect(rugs[0].rotation).toBe(90)
    expect(rugEdges[0]).toBeLessThanOrEqual(table.center[0] - table.width)
    expect(rugEdges[1]).toBeGreaterThanOrEqual(table.center[0] + table.width)
    expect(rugEdges[2]).toBeLessThanOrEqual(table.center[1] - table.depth)
    expect(rugEdges[3]).toBeGreaterThanOrEqual(table.center[1] + table.depth)
    expect(rugEdges[0] - 3.2).toBeGreaterThan(0.85)
    expect(6.4 - rugEdges[1]).toBeGreaterThan(0.85)
    expect(placementIssues(sampleProject)).toEqual([])
  })

  it("opens a furnished kitchen and bathroom with room to stand at the sink", () => {
    const { furniture, room } = sampleProject
    const sink = furniture.find(
      (item) => item.catalogId === "kitchen-sink-unit"
    )
    const toilet = furniture.find(
      (item) => item.catalogId === "bath-compact-toilet"
    )
    expect(sink, "the kitchen opens with a sink").toBeDefined()
    expect(toilet, "the bathroom opens with a toilet").toBeDefined()
    const kitchen = room!.rooms[roomForFurniture(room!.rooms, sink!)]
    const bathroom = room!.rooms[roomForFurniture(room!.rooms, toilet!)]
    expect(kitchen.name).toBe("주방 · 식당")
    expect(bathroom.name).toBe("화장실")
    expect(placementIssues(sampleProject)).toEqual([])
    const box = footprint(sink!)!
    const standing = {
      ...box,
      depth: 0.3,
      center: [
        box.center[0] + box.z[0] * (box.depth + 0.3),
        box.center[1] + box.z[1] * (box.depth + 0.3),
      ] as [number, number],
    }
    expect(insideRoom(kitchen.polygon, standing)).toBe(true)
    for (const other of furniture.filter((item) => item !== sink))
      expect(overlaps(standing, footprint(other)!), other.name).toBe(false)
  })

  it("chooses an interior point for a room with a recessed corner", () => {
    const room = {
      name: "ㄱ자 방",
      polygon: [
        [0, 0],
        [4, 0],
        [4, 1],
        [1, 1],
        [1, 4],
        [0, 4],
      ] as [number, number][],
    }
    const [x, z] = roomCenter(room)
    expect(containsPoint(room.polygon, x, z)).toBe(true)
  })
})
