import * as THREE from "three"
import { expect, it } from "vite-plus/test"

import { walkingSurface } from "../editing/camera-math"
import { sampleProject } from "./data"
import { footprint, overlaps, wallBox } from "./placement-issues"
import {
  animateDoors,
  buildRoomGroup,
  createWalkableTest,
  setManualDoorStates,
  walkerRadius,
  type DoorState,
} from "./room-geometry"
import type { Point2 } from "./types"

const room = sampleProject.room!
const furniture = sampleProject.furniture
const at = (id: string) => furniture.find((item) => item.id === id)!

function roomDoors() {
  const shell = buildRoomGroup({ ...room, rooms: [] }, "3d")
  shell.updateMatrixWorld(true)
  return shell.userData.doors as DoorState[]
}

function expectWalk(points: Point2[]) {
  const doors = roomDoors()
  setManualDoorStates(doors, { "door-master": true, "door-bath": true })
  animateDoors(doors, null, 1)
  const canWalk = walkingSurface(
    createWalkableTest(room, doors),
    room.bounds,
    () => furniture,
    walkerRadius
  )
  for (const [i, [x, z]] of points.slice(1).entries()) {
    const [fromX, fromZ] = points[i]
    const steps = Math.max(
      1,
      Math.ceil(Math.hypot(x - fromX, z - fromZ) / 0.025)
    )
    for (let j = 0; j <= steps; j++) {
      const px = fromX + ((x - fromX) * j) / steps,
        pz = fromZ + ((z - fromZ) * j) / steps
      expect(
        canWalk(px - room.bounds.width / 2, pz - room.bounds.depth / 2),
        `blocked at ${px.toFixed(2)}, ${pz.toFixed(2)}`
      ).toBe(true)
    }
  }
}

it("walks from the bedroom door to both pillow sides via the foot of the bed", () => {
  const box = footprint(at("bed-01"))!
  const [x, z] = box.center
  const left = x - box.width - walkerRadius - 0.02,
    right = x + box.width + walkerRadius + 0.02
  const foot = z + box.depth + walkerRadius + 0.02
  expectWalk([
    [3.2, 3.85],
    [right, 3.85],
    [right, z - 0.53],
    [right, foot],
    [left, foot],
    [left, z - 0.53],
  ])
})

it("walks through the bathroom door to the centre of the basin and the front of the toilet", () => {
  const basin = footprint(at("vanity-01"))!
  const toilet = footprint(at("toilet-01"))!
  const front = basin.center[0] - basin.depth - walkerRadius - 0.02
  expectWalk([
    [7.125, 2.2],
    [7.125, 1.86],
    [front, 1.86],
    [front, basin.center[1]],
    [toilet.center[0], basin.center[1]],
    [toilet.center[0], toilet.center[1] + toilet.depth + walkerRadius + 0.05],
  ])
})

it("swings both doors past the bed and washstand without touching their footprint", () => {
  const doors = roomDoors()
  for (const [id, furnitureId] of [
    ["door-master", "bed-01"],
    ["door-bath", "vanity-01"],
  ]) {
    const door = doors.find((d) => d.id === id)!
    const object = footprint(at(furnitureId))!
    const leaf = door.hinge.children[0] as THREE.Mesh<THREE.BoxGeometry>
    const { width, depth } = leaf.geometry.parameters
    const position = (x: number): Point2 => {
      const p = leaf.localToWorld(new THREE.Vector3(x, 0, 0))
      return [p.x + room.bounds.width / 2, p.z + room.bounds.depth / 2]
    }
    for (let angle = 0; angle <= 85; angle++) {
      door.hinge.rotation.y = -THREE.MathUtils.degToRad(angle)
      const panel = wallBox({
        id,
        a: position(-width / 2),
        b: position(width / 2),
        thickness: depth,
      })
      expect(overlaps(panel, object), id).toBe(false)
    }
  }
})
