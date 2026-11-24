import type { Furniture, Point2, RoomModel } from "@/features/studio/types"
import type { PlanTransform } from "./types"

export type PlanOrientation = Pick<PlanTransform, "mirrorX" | "mirrorZ"> & {
  quarterTurns?: number
}

export type PlanPoseTransform = {
  bounds: RoomModel["bounds"]
  orientation: PlanOrientation
}

function turns({ quarterTurns = 0 }: PlanOrientation) {
  return ((quarterTurns % 4) + 4) % 4
}

function pointTransform(
  { width, depth }: RoomModel["bounds"],
  orientation: PlanOrientation
) {
  const { mirrorX, mirrorZ } = orientation
  const quarterTurns = turns(orientation)
  return ([x, z]: Point2): Point2 => {
    const nextX = mirrorX ? width - x : x
    const nextZ = mirrorZ ? depth - z : z
    switch (quarterTurns) {
      case 1:
        return [depth - nextZ, nextX]
      case 2:
        return [width - nextX, depth - nextZ]
      case 3:
        return [nextZ, width - nextX]
      default:
        return [nextX, nextZ]
    }
  }
}

export function transformRoom(room: RoomModel, transform: PlanOrientation) {
  const reflect = pointTransform(room.bounds, transform)
  const reversesWinding = transform.mirrorX !== transform.mirrorZ
  const polygon = (points: Point2[]) => {
    const reflected = points.map(reflect)
    return reversesWinding ? reflected.reverse() : reflected
  }

  const wallLengths = new Map<string, number>()
  const walls = room.walls.map((wall) => {
    // Reversing the segment on a single mirror also reflects its left-hand
    wallLengths.set(
      wall.id,
      Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
    )
    return {
      ...wall,
      a: reflect(reversesWinding ? wall.b : wall.a),
      b: reflect(reversesWinding ? wall.a : wall.b),
    }
  })

  const openings = room.openings.map((opening) => {
    const length = wallLengths.get(opening.wallId)
    if (!reversesWinding || length === undefined) return { ...opening }
    // Stored spans may extend past the segment by a floating-point tolerance.
    const offset = Math.max(length, opening.to)
    return { ...opening, from: offset - opening.to, to: offset - opening.from }
  })

  return {
    ...room,
    bounds:
      turns(transform) % 2
        ? { width: room.bounds.depth, depth: room.bounds.width }
        : { ...room.bounds },
    outline: polygon(room.outline),
    walls,
    openings,
    rooms: room.rooms.map((label) => ({
      ...label,
      polygon: polygon(label.polygon),
    })),
    ...(room.spawn ? { spawn: reflect(room.spawn) } : {}),
    ...(room.source ? { source: { ...room.source } } : {}),
  }
}

export function transformFurniture(
  items: readonly Furniture[],
  room: Pick<RoomModel, "bounds">,
  transform: PlanOrientation
) {
  const reflect = pointTransform(room.bounds, transform)
  const { mirrorX, mirrorZ } = transform
  return items.map((item) => {
    const [x, z] = reflect([item.x, item.z])
    const angle = item.rotation % 360
    const rotation =
      (mirrorX !== mirrorZ ? -angle : angle) +
      (mirrorX ? 180 : 0) +
      turns(transform) * 90
    return { ...item, x, z, rotation: ((rotation % 360) + 360) % 360 }
  })
}

export function applyPlanPoses(
  items: Furniture[],
  transforms: readonly PlanPoseTransform[]
) {
  return transforms.reduce(
    (furniture, { bounds, orientation }) =>
      transformFurniture(furniture, { bounds }, orientation),
    items
  )
}
