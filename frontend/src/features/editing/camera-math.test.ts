import { expect, it } from "vite-plus/test"
import { buildRoomModel } from "../studio/room-builder"
import { createWalkableTest } from "../studio/room-geometry"
import { fitDistance, stepWalk, zoomDistance } from "./camera-math"

it("fits wider plans farther away on narrow screens and bounds zoom", () => {
  expect(fitDistance(10, 4, 0.5, 40)).toBeGreaterThan(fitDistance(10, 4, 2, 40))
  expect(zoomDistance(5, 0.1, 2, 20)).toBe(2)
  expect(zoomDistance(5, 10, 2, 20)).toBe(20)
})

it("walks relative to heading and stops at walls without tunneling", () => {
  expect(stepWalk([0, 0], Math.PI / 2, [0, 1], 0.1, () => true)[0]).toBeCloseTo(
    0.16
  )
  const next = stepWalk([0, 0], 0, [1, 1], 1, (x) => x <= 0.2 || x > 0.3)
  expect(next[0]).toBeLessThanOrEqual(0.2)
  expect(next[1]).toBeLessThan(-1)
})

it("uses the same wall clearance for walking as WebXR", () => {
  const room = buildRoomModel({
    wallHeight: 2.4,
    rooms: [
      { id: "west", name: "서쪽 방", x: 0, z: 0, width: 4, depth: 4 },
      { id: "east", name: "동쪽 방", x: 4, z: 0, width: 4, depth: 4 },
    ],
  })
  const walkable = createWalkableTest(room)
  const [x, z] = stepWalk([-1, 0], 0, [1, 0], 2, walkable)
  expect(x).toBeGreaterThan(-0.5)
  expect(x).toBeLessThan(-0.15)
  expect(walkable(x, z)).toBe(true)
  expect(walkable(0, 0)).toBe(false)
})
