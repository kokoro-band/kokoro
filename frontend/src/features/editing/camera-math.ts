import { footprint, type Box } from "../studio/placement-issues"
import type { Furniture, Point2 } from "../studio/types"

export type DesktopCamera = "orbit" | "walk" | "top"

export type WalkLens = { heightCm: number; fov: number }
export const defaultWalkLens: WalkLens = { heightCm: 160, fov: 65 }
export const minEyeHeightCm = 40
export const minWalkFov = 25
export const maxWalkFov = 90

export function maxEyeHeightCm(roomHeight: number) {
  return Math.max(
    minEyeHeightCm,
    Math.min(300, Math.floor(roomHeight * 100) - 10)
  )
}

export const noWalkingSpace =
  "걸을 공간이 없어요. 가구를 옮기거나 다른 방을 선택해 주세요."

export function walkingSurface(
  floor: (x: number, z: number) => boolean,
  bounds: { width: number; depth: number },
  furniture: () => Furniture[],
  radius: number
) {
  let previous: Furniture[] | undefined
  let boxes: { id: string; box: Box }[] = []
  return (x: number, z: number, heldId?: string | null) => {
    if (!floor(x, z)) return false
    const items = furniture()
    if (items !== previous) {
      previous = items
      boxes = items.flatMap((item) => {
        const box = footprint(item)
        return box && !box.floorCovering ? [{ id: item.id, box }] : []
      })
    }
    return boxes.every(({ id, box }) => {
      if (id === heldId) return true
      const dx = x + bounds.width / 2 - box.center[0]
      const dz = z + bounds.depth / 2 - box.center[1]
      const edgeX = Math.max(
        0,
        Math.abs(dx * box.x[0] + dz * box.x[1]) - box.width
      )
      const edgeZ = Math.max(
        0,
        Math.abs(dx * box.z[0] + dz * box.z[1]) - box.depth
      )
      return Math.hypot(edgeX, edgeZ) >= radius
    })
  }
}

export function fitDistance(
  width: number,
  depth: number,
  aspect: number,
  verticalFov: number
) {
  const tangent = Math.tan((verticalFov * Math.PI) / 360)
  return (1.18 * Math.max(depth, width / Math.max(aspect, 0.1))) / (2 * tangent)
}

export function zoomDistance(
  distance: number,
  factor: number,
  min: number,
  max: number
) {
  return Math.min(max, Math.max(min, distance * factor))
}

export function stepWalk(
  origin: Point2,
  yaw: number,
  [strafe, forward]: Point2,
  seconds: number,
  walkable: (x: number, z: number) => boolean
) {
  const length = Math.hypot(strafe, forward)
  if (!length || seconds <= 0) return origin
  const distance = (1.6 * seconds) / Math.max(1, length)
  const dx = (Math.cos(yaw) * strafe + Math.sin(yaw) * forward) * distance
  const dz = (Math.sin(yaw) * strafe - Math.cos(yaw) * forward) * distance
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.05)
  let [x, z] = origin
  for (let step = 0; step < steps; step++) {
    if (walkable(x + dx / steps, z)) x += dx / steps
    if (walkable(x, z + dz / steps)) z += dz / steps
  }
  return [x, z] satisfies Point2
}

export function walkSpawn(
  preferred: Point2,
  walkable: (x: number, z: number) => boolean,
  width: number,
  depth: number
) {
  if (walkable(...preferred)) return preferred
  const limit = Math.hypot(width, depth)
  const spacing = Math.max(0.25, limit / 256)
  for (let radius = 0.25; radius <= limit; radius += spacing) {
    const count = Math.ceil((2 * Math.PI * radius) / spacing)
    for (let index = 0; index < count; index++) {
      const angle = (index * 2 * Math.PI) / count
      const x = preferred[0] + radius * Math.cos(angle)
      const z = preferred[1] + radius * Math.sin(angle)
      if (walkable(x, z)) return [x, z] satisfies Point2
    }
  }
  return null
}
