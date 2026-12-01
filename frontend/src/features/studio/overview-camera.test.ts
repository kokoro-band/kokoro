import { PerspectiveCamera, Vector3 } from "three"
import { expect, it } from "vite-plus/test"
import { overviewDistance, overviewOffset } from "./overview-camera"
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

it.each([
  [13, 5],
  [5, 13],
])(
  "gives a long %s by %s m home more room on a portrait screen without clipping its walls",
  (width, depth) => {
    const camera = new PerspectiveCamera(40, 390 / 585, 0.1, 100)
    const target = new Vector3(0, 0.48, 0)
    const opening = new Vector3(5, 11, 7)
    const outline: typeof sampleRoom.outline = [
      [0, 0],
      [width, 0],
      [width, depth],
      [0, depth],
    ]
    const frame = (adapt: boolean) =>
      overviewOffset(
        camera,
        target,
        outline,
        { width, depth },
        2.6,
        opening,
        adapt
      )
    const portrait = frame(true)
    expect(portrait.length()).toBeLessThan(frame(false).length() * 0.9)
    camera.position.copy(target).add(portrait)
    camera.lookAt(target)
    camera.updateMatrixWorld()
    for (const [x, z] of outline) {
      for (const y of [0, 2.6]) {
        const ndc = new Vector3(x - width / 2, y, z - depth / 2).project(camera)
        expect(Math.max(Math.abs(ndc.x), Math.abs(ndc.y))).toBeLessThan(0.9)
      }
    }
    camera.aspect = 1.7
    expect(
      frame(true).normalize().distanceTo(opening.clone().normalize())
    ).toBeLessThan(1e-8)
  }
)
