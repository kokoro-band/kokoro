import { OrthographicCamera, Vector3 } from "three"
import { expect, it } from "vite-plus/test"
import * as plan from "./plan-drag-pan"

function dragPlan() {
  const camera = new OrthographicCamera(-2, 2, 1.5, -1.5)
  const target = new Vector3()
  const viewport = { left: 80, top: 50, width: 480, height: 360 }
  const bounds = { width: 10, depth: 8 }
  const hold = (x: number, y: number, seconds = 1 / 60) =>
    plan.panPlanAtEdge(
      camera,
      target,
      bounds,
      viewport,
      { clientX: x, clientY: y },
      seconds
    )
  return { camera, target, hold }
}

it("follows a held pointer toward the next room and keeps the camera aligned with its target", () => {
  const { camera, target, hold } = dragPlan()
  expect(hold(488, 230)).toBe(false)
  expect(hold(555, 230)).toBe(true)
  expect(target.x).toBeGreaterThan(0)
  expect(camera.position.x).toBe(target.x)
  expect(target.z).toBe(0)
  expect(hold(311, 52)).toBe(true)
  expect(target.z).toBeLessThan(0)
  expect(camera.position.z).toBe(target.z)
  const stopped = target.clone()
  expect(hold(311, 230)).toBe(false)
  expect(hold(562, 52)).toBe(false)
  expect(target).toEqual(stopped)
})

it("stops at the plan boundary and does not snap a camera manually panned past it", () => {
  const { camera, target, hold } = dragPlan()
  for (let frame = 0; frame < 600; frame++) hold(559, 409)
  expect(hold(559, 409)).toBe(false)
  expect(target.x).toBeLessThan(5)
  expect(target.z).toBeLessThan(4)
  target.x = camera.position.x = 7
  expect(hold(559, 230)).toBe(false)
  expect(target.x).toBe(7)
  expect(hold(81, 230)).toBe(true)
  expect(target.x).toBeGreaterThan(6.5)
})

it("maintains screen speed across zoom levels and frame rates", () => {
  const a = dragPlan()
  const b = dragPlan()
  b.camera.zoom = 2
  a.hold(558, 230, 1 / 30)
  b.hold(558, 230, 1 / 60)
  b.hold(558, 230, 1 / 60)
  expect(b.target.x * 2).toBeCloseTo(a.target.x)
})
