import { roomArea } from "@/features/studio/house-navigation"
import { squareMetersPerPyeong } from "@/features/studio/room-builder"
import { roomWallArea, wallSpans } from "@/features/studio/room-finishes"
import type { Point2, RoomModel } from "@/features/studio/types"

import { distance } from "./snapping"

const epsilon = 1e-6

export function exteriorEdges(model: RoomModel) {
  const twiceArea = model.outline.reduce((sum, a, index) => {
    const b = model.outline[(index + 1) % model.outline.length]
    return sum + a[0] * b[1] - b[0] * a[1]
  }, 0)
  const outward = twiceArea < 0 ? 1 : -1
  return model.outline.flatMap((start, index) => {
    const end = model.outline[(index + 1) % model.outline.length]
    const length = distance(start, end)
    if (length < epsilon) return []
    const [x, z] = start
    const ux = (end[0] - x) / length
    const uz = (end[1] - z) / length
    const normal: Point2 = [-uz * outward, ux * outward]
    const onEdge = ([px, pz]: Point2) =>
      Math.abs((px - x) * uz - (pz - z) * ux) < epsilon
    const along = ([px, pz]: Point2) => (px - x) * ux + (pz - z) * uz
    const point = (at: number): Point2 => [x + at * ux, z + at * uz]
    return model.walls.flatMap(({ a, b }) => {
      if (!onEdge(a) || !onEdge(b)) return []
      const first = along(a)
      const second = along(b)
      const from = Math.max(0, Math.min(first, second))
      const to = Math.min(length, Math.max(first, second))
      return to - from > epsilon
        ? [{ a: point(from), b: point(to), normal }]
        : []
    })
  })
}

export function roomQuantities(model: RoomModel, index: number) {
  const label = model.rooms[index]
  const floor = roomArea(label)
  const perimeter = label.polygon.reduce(
    (sum, point, i) =>
      sum + distance(point, label.polygon[(i + 1) % label.polygon.length]),
    0
  )
  const counts = { door: 0, window: 0 }
  for (const wall of model.walls) {
    const spans = wallSpans(model, wall, index)
    for (const opening of model.openings) {
      if (opening.wallId !== wall.id) continue
      if (
        spans.some(
          ({ from, to }) =>
            Math.min(to, opening.to) - Math.max(from, opening.from) > epsilon
        )
      )
        counts[opening.type]++
    }
  }
  return {
    floor,
    pyeong: floor / squareMetersPerPyeong,
    perimeter,
    walls: roomWallArea(model, index),
    counts,
  }
}
