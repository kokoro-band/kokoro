import type { OrthographicCamera, Vector3 } from "three"

type Viewport = Pick<DOMRect, "left" | "top" | "width" | "height">

function panDistance(
  pixel: number,
  pixels: number,
  extent: number,
  center: number,
  house: number,
  seconds: number
) {
  const edge = Math.min(48, pixels * 0.12)
  const speed =
    Math.max(0, 1 - (pixels - pixel) / edge) - Math.max(0, 1 - pixel / edge)
  // Keep the outside wall in view. A manually panned camera can return gradually.
  const limit = Math.max(0, house / 2 - extent * 0.38)
  const step = speed * extent * 0.8 * seconds
  return step > 0
    ? Math.min(step, Math.max(0, limit - center))
    : Math.max(step, Math.min(0, -limit - center))
}

export function panPlanAtEdge(
  camera: OrthographicCamera,
  target: Vector3,
  bounds: { width: number; depth: number },
  viewport: Viewport,
  pointer: Pick<PointerEvent, "clientX" | "clientY">,
  seconds: number
) {
  const x = pointer.clientX - viewport.left
  const y = pointer.clientY - viewport.top
  const { width, height } = viewport
  if (width <= 0 || height <= 0 || x < 0 || x > width || y < 0 || y > height)
    return false
  const dx = panDistance(
    x,
    width,
    (camera.right - camera.left) / camera.zoom,
    target.x,
    bounds.width,
    seconds
  )
  const dz = panDistance(
    y,
    height,
    (camera.top - camera.bottom) / camera.zoom,
    target.z,
    bounds.depth,
    seconds
  )
  if (!dx && !dz) return false
  target.x += dx
  target.z += dz
  camera.position.x += dx
  camera.position.z += dz
  camera.updateMatrixWorld()
  return true
}
