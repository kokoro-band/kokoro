// @vitest-environment happy-dom
import * as THREE from "three"
import { expect, it } from "vite-plus/test"
import { buildDimensionRoom, buildRoomGroup } from "./room-geometry"
import { createFinishPicker } from "./scene-finish-drop"
import type { Point2, RoomModel } from "./types"

const outline: Point2[] = [
  [0, 0],
  [6, 0],
  [6, 4],
  [0, 4],
]
const model: RoomModel = {
  version: 2,
  unit: "m",
  bounds: { width: 6, depth: 4 },
  wallHeight: 2.4,
  outline,
  walls: [
    { id: "north", a: [0, 0], b: [6, 0], thickness: 0.16 },
    { id: "middle", a: [3, 4], b: [3, 0], thickness: 0.16 },
  ],
  openings: [
    {
      id: "door",
      wallId: "north",
      type: "door",
      from: 1,
      to: 2,
      bottom: 0,
      top: 2,
    },
    {
      id: "window",
      wallId: "north",
      type: "window",
      from: 3.3,
      to: 5,
      bottom: 0.9,
      top: 2,
    },
  ],
  rooms: [
    {
      name: "서재",
      polygon: [
        [0, 0],
        [3, 0],
        [3, 4],
        [0, 4],
      ],
      wallFinish: "sage",
    },
    {
      name: "거실",
      polygon: [
        [3, 0],
        [6, 0],
        [6, 4],
        [3, 4],
      ],
    },
  ],
}

function ray(x: number, y: number, z: number, dx: number, dz: number) {
  return new THREE.Raycaster(
    new THREE.Vector3(x, y, z),
    new THREE.Vector3(dx, 0, dz)
  )
}

// Sample what is drawn, including decorative surfaces which skip pointer picking.
function visibleDepth(scene: THREE.Group, sight: THREE.Raycaster) {
  const hits: THREE.Intersection[] = []
  scene.traverse((child) => {
    if (child instanceof THREE.Mesh)
      THREE.Mesh.prototype.raycast.call(child, sight, hits)
  })
  return Math.min(...hits.map((hit) => hit.distance))
}

it.each(["3d", "vr"] as const)(
  "shows an indoor skirting on both room sides and stops at the doorway in %s",
  (mode) => {
    const scene = buildRoomGroup(model, mode)
    scene.updateMatrixWorld(true)
    const margin = (x: number, y: number) =>
      1 - visibleDepth(scene, ray(x, y, -1, 0, -1))
    expect(margin(-2.5, 0.04)).toBeGreaterThan(0.09)
    expect(margin(1.5, 0.04)).toBeGreaterThan(0.09)
    expect(margin(1.5, 0.09)).toBeCloseTo(0.08, 3)
    expect(margin(-1.5, 0.04)).toBeLessThan(0.085)
    expect(1 - visibleDepth(scene, ray(-2.5, 0.04, -3, 0, 1))).toBeCloseTo(
      0.08,
      3
    )
    for (const sign of [-1, 1]) {
      expect(
        1 - visibleDepth(scene, ray(sign, 0.04, 0, -sign, 0))
      ).toBeGreaterThan(0.09)
    }
    const pick = createFinishPicker(model, scene, new THREE.Group())
    expect(pick(ray(-2.5, 0.04, -1, 0, -1))).toEqual({
      index: 0,
      surface: "wallFinish",
    })
  }
)

it("does not run above a low threshold or across 2D door symbols", () => {
  const raised = {
    ...model,
    openings: model.openings.map((o) =>
      o.type === "door" ? { ...o, bottom: 0.035 } : o
    ),
  }
  const scene = buildRoomGroup(raised, "vr")
  scene.updateMatrixWorld(true)
  expect(1 - visibleDepth(scene, ray(-1.5, 0.02, -1, 0, -1))).toBeGreaterThan(
    0.09
  )
  expect(1 - visibleDepth(scene, ray(-1.5, 0.06, -1, 0, -1))).toBeLessThan(
    0.085
  )
  const plan = buildRoomGroup(model, "2d")
  plan.updateMatrixWorld(true)
  expect(visibleDepth(plan, ray(1.5, 0.075, -1, 0, -1))).toBe(Infinity)
})

it.each(["3d", "vr"] as const)(
  "finishes the two actual walls of a dimension-only room in %s",
  (mode) => {
    const room = buildDimensionRoom(mode, { width: 6, depth: 4, height: 2.4 })
    room.updateMatrixWorld(true)
    expect(1 - visibleDepth(room, ray(-1, 0.04, -1, 0, -1))).toBeGreaterThan(
      0.01
    )
    expect(2 - visibleDepth(room, ray(-1, 0.04, 0, -1, 0))).toBeGreaterThan(
      0.01
    )
    expect(visibleDepth(room, ray(0, 0.04, 0, 0, 1))).toBe(Infinity)
  }
)

it("ends the outer skirting where a straight interior partition meets a re-entrant corner", () => {
  const shell = buildRoomGroup(
    {
      ...model,
      outline: [
        [0, 0],
        [6, 0],
        [6, 2],
        [3, 2],
        [3, 4],
        [0, 4],
      ],
      walls: [{ id: "continuous", a: [0, 2], b: [6, 2], thickness: 0.16 }],
      openings: [],
      rooms: [],
    },
    "vr"
  )
  shell.updateMatrixWorld(true)
  for (const side of [-1, 1]) {
    expect(
      1 - visibleDepth(shell, ray(-1, 0.04, side, 0, -side))
    ).toBeGreaterThan(0.09)
  }
  expect(1 - visibleDepth(shell, ray(1.5, 0.04, -1, 0, 1))).toBeGreaterThan(
    0.09
  )
  expect(1 - visibleDepth(shell, ray(1.5, 0.04, 1, 0, -1))).toBeCloseTo(0.08, 3)
})
