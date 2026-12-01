// @vitest-environment happy-dom
import { expect, it } from "vite-plus/test"
import { BoxGeometry, BoxHelper, Mesh, PerspectiveCamera } from "three"
import { followSelection } from "./selection-tools"

it("follows a moved object and hides tools outside or behind the camera", () => {
  const camera = new PerspectiveCamera(45, 2, 0.1, 100)
  camera.position.z = 5
  camera.updateMatrixWorld()
  const mesh = new Mesh(new BoxGeometry(1, 1, 1))
  const outline = new BoxHelper(mesh)
  const toolbar = document.createElement("div")
  Object.defineProperties(toolbar, {
    offsetWidth: { value: 74 },
    offsetHeight: { value: 38 },
  })
  const follow = followSelection()
  function move(x: number, z: number) {
    mesh.position.set(x, 0, z)
    outline.update()
    follow(toolbar, outline, camera, 800, 400)
  }

  move(0, 0)
  const initial = toolbar.style.transform
  expect(toolbar.hidden).toBe(false)
  expect(initial).toContain("400px")
  move(1, 0)
  expect(toolbar.style.transform).not.toBe(initial)
  move(15, 0)
  expect(toolbar.hidden).toBe(true)
  move(0, 10)
  expect(toolbar.hidden).toBe(true)
  move(0, 0)
  expect(toolbar.hidden).toBe(false)
  follow(toolbar, null, camera, 800, 400)
  expect(toolbar.hidden).toBe(true)
})
