import { MathUtils, Vector3, type PerspectiveCamera } from "three"
import type { Point2 } from "./types"

/** Distance along the current viewing angle that keeps the floor and wall tops within the frame. */
export function overviewDistance(
  camera: PerspectiveCamera,
  target: Vector3,
  outline: Point2[],
  bounds: { width: number; depth: number },
  wallHeight: number
) {
  const verticalSlope =
    Math.tan(MathUtils.degToRad(camera.getEffectiveFOV() / 2)) * 0.88
  const horizontalSlope = verticalSlope * camera.aspect
  const inverseRotation = camera.quaternion.clone().invert()
  const point = new Vector3()
  let distance = camera.near
  for (const [x, z] of outline) {
    for (const y of [0, wallHeight]) {
      point
        .set(x - bounds.width / 2, y, z - bounds.depth / 2)
        .sub(target)
        .applyQuaternion(inverseRotation)
      distance = Math.max(
        distance,
        point.z +
          Math.max(
            camera.near,
            Math.abs(point.x) / horizontalSlope,
            Math.abs(point.y) / verticalSlope
          )
      )
    }
  }
  return distance
}

/** Frame an entire house on a portrait display without turning its cutaway walls away from the viewer. */
export function overviewOffset(
  camera: PerspectiveCamera,
  target: Vector3,
  outline: Point2[],
  bounds: { width: number; depth: number },
  wallHeight: number,
  openingOffset: Vector3,
  adaptToPortrait: boolean
) {
  const probe = camera.clone()
  function frame(direction: Vector3) {
    probe.position.copy(target).add(direction)
    probe.lookAt(target)
    return direction
      .clone()
      .setLength(overviewDistance(probe, target, outline, bounds, wallHeight))
  }
  const opening = frame(openingOffset)
  if (!adaptToPortrait || camera.aspect >= 1) return opening

  const horizontal = Math.hypot(openingOffset.x, openingOffset.z)
  const azimuth = MathUtils.degToRad(bounds.width > bounds.depth ? 78 : 12)
  const portrait = frame(
    new Vector3(
      Math.sin(azimuth) * horizontal,
      openingOffset.y,
      Math.cos(azimuth) * horizontal
    )
  )
  // Keep the familiar diagonal unless the alternate angle permits a visibly closer view.
  return portrait.length() < opening.length() * 0.9 ? portrait : opening
}
