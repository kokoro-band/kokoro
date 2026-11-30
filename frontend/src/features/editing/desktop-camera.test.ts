// @vitest-environment happy-dom
import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { expect, it, vi } from "vite-plus/test"
import { createDesktopCamera } from "./desktop-camera"

it("moves the focused visitor without sending furniture shortcuts and clears held keys on blur", () => {
  const viewport = document.createElement("div")
  const canvas = document.createElement("canvas")
  viewport.append(canvas)
  document.body.append(viewport)
  const camera = new THREE.PerspectiveCamera(40, 2, 0.1, 100)
  camera.position.set(5, 11, 7)
  const orbit = camera.position.clone()
  const controls = new OrbitControls(camera, canvas)
  const restoreOrbit = () => {
    camera.position.copy(orbit)
    controls.target.set(0, 0, 0)
    controls.update()
  }
  const noSpace = vi.fn()
  const visitor = createDesktopCamera({
    camera,
    controls,
    canvas,
    viewport,
    center: [0, 0],
    findSpawn: () => [1, 1],
    scope: { width: 5, depth: 4, height: 2.4 },
    walkable: () => true,
    restoreOrbit,
    onNoSpace: noSpace,
  })
  const furnitureShortcut = vi.fn()
  document.addEventListener("keydown", furnitureShortcut)
  try {
    visitor.setView("walk")
    visitor.enablePan(true)
    expect(controls.enabled).toBe(false)
    expect(camera.position.toArray()).toEqual([1, 1.6, 1])
    const forward = new KeyboardEvent("keydown", {
      code: "ArrowUp",
      bubbles: true,
      cancelable: true,
    })
    viewport.dispatchEvent(forward)
    visitor.update(0.5)
    expect(camera.position.z).toBeCloseTo(0.2)
    const zoomButton = document.createElement("button")
    viewport.append(zoomButton)
    const arrow = new KeyboardEvent("keydown", {
      code: "ArrowRight",
      bubbles: true,
      cancelable: true,
    })
    zoomButton.dispatchEvent(arrow)
    expect(arrow.defaultPrevented).toBe(false)
    expect(furnitureShortcut).not.toHaveBeenCalled()
    viewport.dispatchEvent(new FocusEvent("blur"))
    visitor.update(0.5)
    expect(camera.position.z).toBeCloseTo(0.2)
    visitor.step(-1)
    expect(camera.position.z).toBeCloseTo(0.6)
    visitor.zoom(0.8)
    expect(camera.fov).toBe(52)
    const beforeLens = camera.position.clone()
    const direction = camera.quaternion.clone()
    const projection = camera.projectionMatrix.clone()
    visitor.setWalkLens({ heightCm: 125, fov: 82 })
    expect(camera.position.toArray()).toEqual([
      beforeLens.x,
      1.25,
      beforeLens.z,
    ])
    expect(camera.quaternion.angleTo(direction)).toBeLessThan(1e-7)
    expect(camera.fov).toBe(82)
    expect(camera.projectionMatrix.equals(projection)).toBe(false)
    visitor.step(1)
    expect(camera.position.y).toBe(1.25)
    visitor.setWalkLens({ heightCm: 300, fov: 90 })
    expect(camera.position.y).toBe(2.3)
    visitor.setView("top")
    expect(controls.enabled).toBe(true)
    expect(controls.enableRotate).toBe(false)
    expect(camera.position.y).toBeGreaterThan(8)
    visitor.setView("orbit")
    expect(controls.enableRotate).toBe(true)
    expect(camera.position.distanceTo(orbit)).toBeLessThan(1e-8)
    expect(noSpace).not.toHaveBeenCalled()
  } finally {
    visitor.dispose()
    controls.dispose()
    document.removeEventListener("keydown", furnitureShortcut)
    viewport.remove()
  }
})
