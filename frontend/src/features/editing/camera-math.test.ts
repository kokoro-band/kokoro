// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test"
import { buildRoomModel } from "../studio/room-builder"
import type { Furniture } from "../studio/types"
import {
  animateDoors,
  buildRoomGroup,
  setManualDoorStates,
  createWalkableTest,
  walkerRadius,
  type DoorState,
} from "../studio/room-geometry"
import {
  fitDistance,
  stepWalk,
  zoomDistance,
  walkSpawn,
  walkingSurface,
} from "./camera-math"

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

it("blocks a rotated piece with the visitor's clearance and follows furniture changes", () => {
  const sofa: Furniture = {
    id: "f",
    catalogId: "custom",
    category: "소파",
    name: "소파",
    color: "#eee",
    x: 3,
    z: 2,
    rotation: 90,
    size: { width: 2, depth: 0.5, height: 1 },
  }
  let items = [sofa]
  const allowed = walkingSurface(
    () => true,
    { width: 6, depth: 4 },
    () => items,
    walkerRadius
  )
  const rug: Furniture = {
    ...sofa,
    id: "rug",
    catalogId: "rug-stripe",
    category: "장식",
    size: undefined,
  }
  items = [rug]
  expect(allowed(0, 0)).toBe(true)
  items = [rug, sofa]
  expect(allowed(0, 0.9)).toBe(false)
  expect(allowed(0, 0.9, sofa.id)).toBe(true)
  expect(allowed(0, 0.9, "other")).toBe(false)
  expect(allowed(0.7, 0)).toBe(true)
  const start = walkSpawn([0, 0], (x, z) => x < 0 && allowed(x, z), 3, 4)
  expect(start).not.toBeNull()
  expect(start![0]).toBeLessThan(0)
  expect(allowed(...start!)).toBe(true)
  expect(walkSpawn([0, 0], () => false, 1, 1)).toBeNull()
  items = [{ ...sofa, x: 1 }]
  expect(allowed(0, 0.9)).toBe(true)
})

it("crosses the open door and stops against the same door when closed", () => {
  const room = buildRoomModel({
    wallHeight: 2.4,
    rooms: [
      { id: "west", name: "서쪽", x: 0, z: 0, width: 4, depth: 4 },
      { id: "east", name: "동쪽", x: 4, z: 0, width: 4, depth: 4 },
    ],
  })
  const wall = room.walls.find((w) => w.a[0] === 4 && w.b[0] === 4)!
  room.openings = [
    {
      id: "door",
      wallId: wall.id,
      type: "door",
      from: 1.2,
      to: 2.8,
      bottom: 0,
      top: 2.1,
    },
  ]
  const group = buildRoomGroup(room, "vr")
  const doors = group.userData.doors as DoorState[]
  const allowed = createWalkableTest(room, doors)
  expect(stepWalk([-1, 0], Math.PI / 2, [0, 1], 1.4, allowed)[0]).toBeLessThan(
    -0.25
  )
  setManualDoorStates(doors, { door: true })
  animateDoors(doors, null, 1)
  expect(
    stepWalk([-1, 0], Math.PI / 2, [0, 1], 1.4, allowed)[0]
  ).toBeGreaterThan(1)
})
