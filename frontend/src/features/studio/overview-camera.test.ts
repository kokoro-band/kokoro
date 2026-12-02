import { PerspectiveCamera, Vector3 } from "three"
import { expect, it } from "vite-plus/test"
import { overviewDistance } from "./overview-camera"
import { sampleRoom } from "./sample-room"

it.each([0.55, 1, 2.4])(
  "frames the entire outline and walls at aspect %s",
  (aspect) => {
    const camera = new PerspectiveCamera(40, aspect, 0.1, 100)
    const target = new Vector3(0, 0.48, 0)
    const angle = new Vector3(5, 11, 7).normalize()
    camera.position.copy(target).add(angle)
    camera.lookAt(target)
    const { outline, bounds, wallHeight } = sampleRoom
    const distance = overviewDistance(
      camera,
      target,
      outline,
      bounds,
      wallHeight
    )
    camera.position.copy(target).addScaledVector(angle, distance)
    camera.updateMatrixWorld()
    const corners = outline.flatMap(([x, z]) =>
      [0, wallHeight].map((y) =>
        new Vector3(x - bounds.width / 2, y, z - bounds.depth / 2).project(
          camera
        )
      )
    )
    const extent = Math.max(
      ...corners.flatMap((point) => [Math.abs(point.x), Math.abs(point.y)])
    )
    expect(extent).toBeLessThan(0.94)
    expect(extent).toBeGreaterThan(0.8)
    expect(corners.every((point) => Math.abs(point.z) < 1)).toBe(true)
  }
)
