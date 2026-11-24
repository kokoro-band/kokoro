import type { Point2, Wall } from "@/features/studio/types"

export type Guide = { axis: "x" | "z"; at: number }
export type Measurement = { id: number; start: Point2; end: Point2 }
type Segment = Pick<Wall, "a" | "b">

const epsilon = 1e-6

const grid = (value: number) => Math.round(value * 10) / 10

export const distance = (a: Point2, b: Point2) =>
  Math.hypot(a[0] - b[0], a[1] - b[1])

function nearest(point: Point2, candidates: Point2[], tolerance: number) {
  let result: Point2 | undefined
  let closest = tolerance
  for (const candidate of candidates) {
    const gap = distance(point, candidate)
    if (gap > closest) continue
    result = candidate
    closest = gap
  }
  return result
}

function projectToWall([x, z]: Point2, { a, b }: Segment): Point2 {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const t =
    dx || dz
      ? Math.min(
          1,
          Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx ** 2 + dz ** 2))
        )
      : 0
  return [a[0] + dx * t, a[1] + dz * t]
}

function lockedPoint(point: Point2, wall: Segment, axis: 0 | 1) {
  const delta = wall.b[axis] - wall.a[axis]
  if (Math.abs(delta) < epsilon) {
    return Math.abs(wall.a[axis] - point[axis]) < epsilon
      ? projectToWall(point, wall)
      : null
  }
  const t = (point[axis] - wall.a[axis]) / delta
  if (t < 0 || t > 1) return null
  const projected: Point2 = [
    wall.a[0] + (wall.b[0] - wall.a[0]) * t,
    wall.a[1] + (wall.b[1] - wall.a[1]) * t,
  ]
  projected[axis] = point[axis]
  return projected
}

export function snapMeasurement(
  raw: Point2,
  walls: Segment[],
  tolerance: number,
  anchor?: Point2
) {
  const lock =
    anchor &&
    (Math.abs(raw[0] - anchor[0]) >= Math.abs(raw[1] - anchor[1]) ? 1 : 0)
  const point: Point2 = [...raw]
  if (lock !== undefined && anchor) point[lock] = anchor[lock]
  const endpoints = walls
    .flatMap(({ a, b }) => [a, b])
    .filter((end) => lock === undefined || end[lock] === point[lock])
  const edges = walls.flatMap((wall) => {
    const projected =
      lock === undefined
        ? projectToWall(point, wall)
        : lockedPoint(point, wall, lock)
    return projected ? [projected] : []
  })
  const fallback: Point2 = [grid(point[0]), grid(point[1])]
  if (lock !== undefined) fallback[lock] = point[lock]
  return (
    nearest(point, endpoints, tolerance) ??
    nearest(point, edges, tolerance) ??
    fallback
  )
}

export function guideAdjustment(
  guides: readonly Guide[],
  axis: Guide["axis"],
  edges: number[],
  tolerance: number
) {
  let adjustment: number | undefined
  let closest = tolerance
  for (const guide of guides) {
    if (guide.axis !== axis) continue
    for (const edge of edges) {
      const delta = guide.at - edge
      if (Math.abs(delta) > closest) continue
      adjustment = delta
      closest = Math.abs(delta)
    }
  }
  return adjustment
}
