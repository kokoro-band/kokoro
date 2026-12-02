import { catalog } from "../studio/data"
import { containsPoint } from "../studio/house-navigation"
import type {
  Furniture,
  Point2,
  Project,
  RoomLabel,
  Wall,
} from "../studio/types"

function mountingSegments(project: Project, polygon: Point2[]) {
  const walls = project.room?.walls
  if (!walls?.length) {
    return polygon.map((a, index) => ({
      a,
      b: polygon[(index + 1) % polygon.length],
      thickness: 0,
    }))
  }
  return walls.flatMap((wall) => {
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
    if (!length) return []
    const openings = (project.room?.openings ?? [])
      .filter((opening) => opening.wallId === wall.id)
      .sort((a, b) => a.from - b.from)
    const segments: Pick<Wall, "a" | "b" | "thickness">[] = []
    const at = (distance: number): Point2 => [
      wall.a[0] + ((wall.b[0] - wall.a[0]) * distance) / length,
      wall.a[1] + ((wall.b[1] - wall.a[1]) * distance) / length,
    ]
    let start = 0
    for (const { from, to } of [...openings, { from: length, to: length }]) {
      if (from > start)
        segments.push({ a: at(start), b: at(from), thickness: wall.thickness })
      start = Math.max(start, to)
    }
    return segments
  })
}

export function snapToWall(
  project: Project,
  item: Furniture,
  focus?: RoomLabel | null,
  isFree: (candidate: Furniture) => boolean = () => true
) {
  const size = catalog.find((entry) => entry.id === item.catalogId)
  if (!size) return null
  const { width, depth } = project.room?.bounds ?? project.dimensions
  const polygon = focus?.polygon ??
    project.room?.rooms.find((room) =>
      containsPoint(room.polygon, item.x, item.z)
    )?.polygon ??
    project.room?.outline ?? [
      [0, 0],
      [width, 0],
      [width, depth],
      [0, depth],
    ]
  const halfWidth = size.width / 2
  const distanceToItem = (candidate: Furniture) =>
    Math.hypot(candidate.x - item.x, candidate.z - item.z)
  let best: Furniture | null = null
  let bestDistance = Infinity

  for (const { a, b, thickness } of mountingSegments(project, polygon)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < size.width) continue
    const tx = (b[0] - a[0]) / length
    const tz = (b[1] - a[1]) / length
    const projection = (item.x - a[0]) * tx + (item.z - a[1]) * tz
    const nearest = Math.max(
      halfWidth,
      Math.min(length - halfWidth, projection)
    )
    const offset = thickness / 2 + size.depth / 2 + 1e-6
    for (const direction of [1, -1]) {
      const rotation =
        ((Math.atan2(tz * direction, tx * direction) * 180) / Math.PI + 360) %
        360
      const consider = (along: number) => {
        const x = a[0] + tx * along - tz * direction * offset
        const z = a[1] + tz * along + tx * direction * offset
        const candidate = { ...item, x, z, rotation }
        const distance = distanceToItem(candidate)
        if (
          distance >= bestDistance ||
          !containsPoint(polygon, x, z) ||
          !isFree(candidate)
        )
          return false
        best = candidate
        bestDistance = distance
        return true
      }
      const towardRoom = direction * offset
      const normalDistance =
        -(item.x - a[0]) * tz + (item.z - a[1]) * tx - towardRoom
      if (
        Math.hypot(nearest - projection, normalDistance) >= bestDistance ||
        consider(nearest)
      )
        continue
      for (const sign of [-1, 1]) {
        const limit = sign < 0 ? halfWidth : length - halfWidth
        const steps = Math.ceil(Math.abs(limit - nearest) / 0.1)
        for (let step = 1; step <= steps; step++) {
          const along = nearest + ((limit - nearest) * step) / steps
          if (consider(along)) break
        }
      }
    }
  }
  return best
}
