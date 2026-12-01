import { describe, expect, it } from "vite-plus/test"

import { transferFurniture } from "./floor-furniture"
import { twoFloorProject } from "./floors.test-data"
import { buildRoomModel } from "./room-builder"
import type { Furniture } from "./types"

function room(width: number) {
  return buildRoomModel({
    wallHeight: 2.4,
    rooms: [{ id: "target", name: "다락", x: 0, z: 0, width, depth: width }],
  })
}
const custom: Furniture = {
  id: "measured",
  catalogId: "custom-box",
  name: "실측 책장",
  category: "수납",
  color: "#775544",
  rotation: 90,
  flipX: true,
  flipZ: true,
  x: 2,
  z: 2,
  size: { width: 1.5, depth: 0.4, height: 1.8 },
}
function example() {
  const project = twoFloorProject()
  project.room = room(6)
  project.furniture = [custom]
  project.floors![1].room = room(4)
  project.floors![1].furniture = []
  return project
}
const target = { floorId: "floor-up", roomIndex: 0 }

describe("moving furniture between floors", () => {
  it("preserves the custom size and exact former pose and order through the inverse move", () => {
    const source = example()
    const moved = transferFurniture(source, custom.id, target)
    expect(moved.project.furniture[0]).toMatchObject({
      size: custom.size,
      flipX: true,
      flipZ: true,
      rotation: 90,
      color: custom.color,
    })
    expect(
      transferFurniture(moved.project, custom.id, moved.inverse.slot).project
        .furniture
    ).toEqual(source.furniture)
    expect(source.floors![1].furniture).toEqual([])
  })
  it("does not remove the original when the destination has no space or already holds the same ID", () => {
    const source = example()
    source.floors![1].room = room(1)
    expect(() => transferFurniture(source, custom.id, target)).toThrow(
      "자리가 없어요"
    )
    source.floors![1].room = room(4)
    source.floors![1].furniture = [{ ...custom, x: 1, z: 1 }]
    expect(() => transferFurniture(source, custom.id, target)).toThrow(
      "같은 ID"
    )
    expect(source.furniture).toEqual([custom])
    expect(source.floors![1].furniture).toHaveLength(1)
  })
  it("restores a pre-existing overlap only if the former floor has the same obstacles", () => {
    const source = example()
    source.furniture.push({ ...custom, id: "second" })
    const moved = transferFurniture(source, custom.id, target)
    const restored = transferFurniture(
      moved.project,
      custom.id,
      moved.inverse.slot
    )
    expect(restored.project.furniture).toEqual(source.furniture)
    const changed = structuredClone(moved.project)
    changed.floors![0].furniture![0].x += 0.01
    expect(() =>
      transferFurniture(changed, custom.id, moved.inverse.slot)
    ).toThrow("원래 자리")
    const newOutline = structuredClone(moved.project)
    newOutline.floors![0].room!.rooms[0].polygon[0] = [0.1, 0.1]
    expect(() =>
      transferFurniture(newOutline, custom.id, moved.inverse.slot)
    ).toThrow("원래 자리")
    const newWall = structuredClone(moved.project)
    newWall.floors![0].room!.walls[0].thickness += 0.02
    expect(() =>
      transferFurniture(newWall, custom.id, moved.inverse.slot)
    ).toThrow("원래 자리")
  })

  it("keeps locked furniture on its original floor", () => {
    const source = example()
    source.furniture = [{ ...custom, locked: true }]
    expect(() => transferFurniture(source, custom.id, target)).toThrow("잠금")
    expect(source.floors![1].furniture).toEqual([])
    expect(source.furniture[0].locked).toBe(true)
  })
})
