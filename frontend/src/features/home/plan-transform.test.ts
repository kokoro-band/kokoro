import { describe, expect, it } from "vite-plus/test"
import { sampleProject } from "@/features/studio/data"
import { footprint, placementIssues } from "@/features/studio/placement-issues"
import { parseStoredProject } from "@/features/studio/project-validation"
import { sampleRoom } from "@/features/studio/sample-room"
import type { Point2, Wall } from "@/features/studio/types"
import { transformFurniture, transformRoom } from "./plan-transform"

function winding(polygon: Point2[]) {
  return Math.sign(
    polygon.reduce((area, [x, z], index) => {
      const [nextX, nextZ] = polygon[(index + 1) % polygon.length]
      return area + x * nextZ - z * nextX
    }, 0)
  )
}

function pointAlong({ a, b }: Wall, distance: number) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  return a.map(
    (value, index) => value + ((b[index] - value) * distance) / length
  )
}

describe("plan mirroring", () => {
  it.each([
    { mirrorX: true, mirrorZ: false, rotation: 155 },
    { mirrorX: false, mirrorZ: true, rotation: 335 },
    { mirrorX: true, mirrorZ: true, rotation: 205 },
  ])(
    "reflects geometry, opening spans and furniture for $mirrorX/$mirrorZ",
    ({ rotation, ...transform }) => {
      const original = structuredClone(sampleRoom)
      const room = transformRoom(original, transform)
      const furniture = transformFurniture(
        sampleProject.furniture,
        original,
        transform
      )
      const reflect = ([x, z]: number[]) => [
        transform.mirrorX ? original.bounds.width - x : x,
        transform.mirrorZ ? original.bounds.depth - z : z,
      ]
      expect(room.spawn).toEqual(reflect(original.spawn!))
      expect(winding(room.outline)).toBe(winding(original.outline))
      for (const [index, label] of room.rooms.entries()) {
        expect(winding(label.polygon)).toBe(
          winding(original.rooms[index].polygon)
        )
        expect(label.polygon).toEqual(
          expect.arrayContaining(original.rooms[index].polygon.map(reflect))
        )
      }
      for (const [index, opening] of original.openings.entries()) {
        const mirrored = room.openings[index]
        const wall = original.walls.find(({ id }) => id === opening.wallId)!
        const nextWall = room.walls.find(({ id }) => id === mirrored.wallId)!
        const expected = [opening.from, opening.to]
          .map((d) => reflect(pointAlong(wall, d)))
          .sort(([ax, az], [bx, bz]) => ax - bx || az - bz)
        const positions = [mirrored.from, mirrored.to]
          .map((d) => pointAlong(nextWall, d))
          .sort(([ax, az], [bx, bz]) => ax - bx || az - bz)
        positions.forEach(([x, z], i) => {
          expect(x).toBeCloseTo(expected[i][0])
          expect(z).toBeCloseTo(expected[i][1])
        })
      }
      expect(furniture[2].rotation).toBe(rotation)
      expect(footprint(furniture[2])?.center).toEqual(
        reflect([sampleProject.furniture[2].x, sampleProject.furniture[2].z])
      )
      const project = { ...sampleProject, room, furniture }
      expect(parseStoredProject(project).room?.openings).toEqual(room.openings)
      expect(placementIssues(project)).toEqual(placementIssues(sampleProject))
      expect(original).toEqual(sampleRoom)
    }
  )

  it("normalizes stored angles without changing coordinates when both toggles are off", () => {
    const [item] = transformFurniture(
      [{ ...sampleProject.furniture[0], rotation: -385 }],
      sampleRoom,
      { mirrorX: false, mirrorZ: false }
    )
    expect(item).toEqual({ ...sampleProject.furniture[0], rotation: 335 })
  })
})

it("rotates a rectangular plan, its openings, and furniture clockwise together", () => {
  const transform = { mirrorX: false, mirrorZ: false, quarterTurns: 1 }
  const room = transformRoom(sampleRoom, transform)
  const furniture = transformFurniture(
    sampleProject.furniture,
    sampleRoom,
    transform
  )
  expect(room.bounds).toEqual({
    width: sampleRoom.bounds.depth,
    depth: sampleRoom.bounds.width,
  })
  for (const opening of sampleRoom.openings) {
    const originalWall = sampleRoom.walls.find(
      ({ id }) => id === opening.wallId
    )!
    const nextWall = room.walls.find(({ id }) => id === opening.wallId)!
    const rotated = room.openings.find(({ id }) => id === opening.id)!
    const [x, z] = pointAlong(originalWall, opening.from)
    const [nextX, nextZ] = pointAlong(nextWall, rotated.from)
    expect(nextX).toBeCloseTo(sampleRoom.bounds.depth - z)
    expect(nextZ).toBeCloseTo(x)
  }
  expect(furniture[2].rotation).toBe(
    (sampleProject.furniture[2].rotation + 90) % 360
  )
  expect(placementIssues({ ...sampleProject, room, furniture })).toEqual(
    placementIssues(sampleProject)
  )
})
