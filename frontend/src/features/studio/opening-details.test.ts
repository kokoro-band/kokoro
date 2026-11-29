import * as THREE from "three"
import { expect, it } from "vite-plus/test"
import {
  animateDoors,
  buildRoomGroup,
  type DoorState,
  setManualDoorStates,
} from "./room-geometry"
import type { RoomModel } from "./types"

function house(
  type: "door" | "window",
  width: number,
  front = false
): RoomModel {
  const z = front ? 4 : 0
  return {
    version: 2,
    unit: "m",
    wallHeight: 2.4,
    bounds: { width: 4, depth: 4 },
    outline: [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
    walls: [{ id: "wall", a: [0, z], b: [4, z], thickness: 0.16 }],
    openings: [
      {
        id: "opening",
        wallId: "wall",
        type,
        from: 2 - width / 2,
        to: 2 + width / 2,
        bottom: type === "window" ? 0.85 : 0,
        top: 2.1,
      },
    ],
    rooms: [],
  }
}

it.each(["3d", "vr"] as const)(
  "keeps both door levers at hand height as the leaf opens in %s",
  (mode) => {
    const scene = buildRoomGroup(house("door", 0.9), mode)
    const [door] = scene.userData.doors as DoorState[]
    for (const open of [false, true]) {
      setManualDoorStates([door], { opening: open })
      animateDoors([door], null, 1)
      scene.updateMatrixWorld(true)
      for (const side of [-1, 1]) {
        const origin = door.hinge.localToWorld(
          new THREE.Vector3(0.8 - 0.085, 1, side * 0.25)
        )
        const axis = new THREE.Vector3(0, 0, -side).transformDirection(
          door.hinge.matrixWorld
        )
        const hit = new THREE.Raycaster(origin, axis).intersectObject(
          door.hinge,
          true
        )[0]
        expect(hit).toBeDefined()
        const point = door.hinge.worldToLocal(hit.point.clone())
        expect(side * point.z).toBeGreaterThan(0.055)
        expect(side * point.z).toBeLessThan(0.1)
      }
    }
  }
)

it.each(["3d", "vr"] as const)(
  "frames a wide window and leaves a narrow pane clear in %s",
  (mode) => {
    for (const [width, divided] of [
      [1.6, true],
      [0.7, false],
    ] as const) {
      const scene = buildRoomGroup(house("window", width), mode)
      scene.updateMatrixWorld(true)
      const ray = new THREE.Raycaster(
        new THREE.Vector3(0, 1.45, -1),
        new THREE.Vector3(0, 0, -1)
      )
      const hit = ray.intersectObject(scene.getObjectByName("wall")!, true)[0]
      const mesh = hit.object as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >
      expect(mesh.material.transparent).toBe(!divided)
      ray.ray.origin.y = 0.86
      const sill = ray.intersectObject(scene.getObjectByName("wall")!, true)[0]
      expect(sill.point.z + 2).toBeGreaterThan(0.11)
    }
  }
)

it("cuts away door hardware below hand height and leaves low walls and plan symbols intact", () => {
  for (const mode of ["3d", "2d"] as const) {
    const scene = buildRoomGroup(house("door", 0.9, true), mode, undefined, {
      overview: true,
    })
    const [door] = scene.userData.doors as DoorState[]
    const bounds = new THREE.Box3().setFromObject(door.hinge)
    expect(bounds.max.y).toBeLessThan(0.8)
  }
})

it("keeps the passage below a raised door leaf clear", () => {
  const model = house("door", 0.9)
  model.openings[0].bottom = 0.32
  const scene = buildRoomGroup(model, "vr")
  const [door] = scene.userData.doors as DoorState[]
  scene.updateMatrixWorld(true)
  const ray = new THREE.Raycaster(
    door.hinge.localToWorld(new THREE.Vector3(0.4, 0.2, 0.25)),
    new THREE.Vector3(0, 0, -1).transformDirection(door.hinge.matrixWorld)
  )
  expect(ray.intersectObject(door.hinge, true)).toHaveLength(0)
  ray.ray.origin.y = 0.4
  expect(ray.intersectObject(door.hinge, true).length).toBeGreaterThan(0)
})

it("keeps the oak grain at the same physical scale on full and cutaway door leaves", () => {
  const model = house("door", 0.9, true)
  const veneer = new THREE.Texture()
  for (const mode of ["3d", "vr"] as const) {
    const scene = buildRoomGroup(model, mode, undefined, {
      overview: true,
      floorMaps: new Map([["door-oak", veneer]]),
    })
    const [door] = scene.userData.doors as DoorState[]
    const leaf = door.hinge.children[0] as THREE.Mesh<
      THREE.BoxGeometry,
      THREE.MeshStandardMaterial
    >
    expect(leaf.material.map).toBe(veneer)
    const uv = leaf.geometry.getAttribute("uv")
    const normals = leaf.geometry.getAttribute("normal")
    const front = Array.from({ length: uv.count }, (_, i) => i).filter(
      (i) => normals.getZ(i) > 0.9
    )
    const us = front.map((i) => uv.getX(i))
    const vs = front.map((i) => uv.getY(i))
    expect(Math.max(...us) - Math.min(...us)).toBeCloseTo(0.8)
    expect(Math.max(...vs) - Math.min(...vs)).toBeCloseTo(
      mode === "vr" ? 2.05 : 0.69
    )
  }
})
