import * as THREE from "three"

import { activeFloorId, floorEntries } from "./floors"
import { buildRoomGroup } from "./room-geometry"
import type { Project, RoomModel } from "./types"

type StackSource = Pick<Project, "floors" | "activeFloorId">

/**
 * The selected floor is always drawn at y = 0 so picking, dragging and WebXR
 * keep their floor plane. Other floors sit above or below it by the
 * difference in elevation. Floors share the plan origin (top-left of bounds).
 */
export type FloorGhost = { id: string; room: RoomModel; offset: number }

const ghostOpacity = 0.16
const fallbackBounds = { width: 5.8, depth: 4.2 }

/** Reads only the floor list, so furniture edits keep the same ghosts. */
export function floorGhosts(project: StackSource): FloorGhost[] {
  const source = { ...project, furniture: [] }
  const entries = floorEntries(source)
  if (entries.length < 2) return []
  const selected = activeFloorId(source)
  const base = entries.find((entry) => entry.floor.id === selected)!.floor
  return entries.flatMap((entry) =>
    entry.floor.id === selected || !entry.room
      ? []
      : [
          {
            id: entry.floor.id,
            room: entry.room,
            offset:
              Math.round((entry.floor.elevation - base.elevation) * 1000) /
              1000,
          },
        ]
  )
}

function fade(material: THREE.Material) {
  const faded = material.clone()
  faded.transparent = true
  faded.opacity = ghostOpacity
  faded.depthWrite = false
  return faded
}

export function buildFloorGhosts(
  ghosts: FloorGhost[],
  active: RoomModel | undefined
) {
  if (!ghosts.length) return null
  const activeBounds = active?.bounds ?? fallbackBounds
  const stack = new THREE.Group()
  stack.name = "floor-ghosts"
  for (const ghost of ghosts) {
    const group = buildRoomGroup(ghost.room, "3d")
    const remove: THREE.Object3D[] = []
    group.traverse((object) => {
      object.raycast = () => undefined
      if (object instanceof THREE.Sprite || object instanceof THREE.GridHelper)
        remove.push(object)
      else if (
        object instanceof THREE.Mesh ||
        object instanceof THREE.LineSegments
      ) {
        const previous = object.material
        object.material = Array.isArray(previous)
          ? previous.map(fade)
          : fade(previous)
        ;[previous].flat().forEach((material) => material.dispose())
      }
    })
    for (const object of remove) object.removeFromParent()
    group.userData = { floorId: ghost.id }
    group.position.set(
      (ghost.room.bounds.width - activeBounds.width) / 2,
      ghost.offset,
      (ghost.room.bounds.depth - activeBounds.depth) / 2
    )
    stack.add(group)
  }
  return stack
}
