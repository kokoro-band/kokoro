import type { Point2 } from "../studio/types"

export type DesktopCamera = "orbit" | "walk" | "top"
export type CameraAction = "fit" | "reset" | "zoomIn" | "zoomOut"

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
  for (let radius = 0.25; radius <= Math.hypot(width, depth); radius += 0.25) {
    const count = Math.ceil((2 * Math.PI * radius) / 0.25)
    for (let index = 0; index < count; index++) {
      const angle = (index * 2 * Math.PI) / count
      const x = preferred[0] + radius * Math.cos(angle)
      const z = preferred[1] + radius * Math.sin(angle)
      if (walkable(x, z)) return [x, z] satisfies Point2
    }
  }
  return preferred
}
