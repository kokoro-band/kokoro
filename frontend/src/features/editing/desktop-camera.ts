import * as THREE from "three"
import type { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { walkDirections } from "../studio/shortcuts"
import type { Point2 } from "../studio/types"
import {
  fitDistance,
  stepWalk,
  walkSpawn,
  zoomDistance,
  type CameraAction,
  type DesktopCamera,
} from "./camera-math"

export function createDesktopCamera({
  camera,
  controls,
  canvas,
  viewport,
  center,
  spawn,
  scope,
  bounds,
  walkable,
  isPlan,
}: {
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  canvas: HTMLCanvasElement
  viewport: HTMLElement
  center: Point2
  spawn: Point2
  scope: { width: number; depth: number; height: number }
  bounds: { width: number; depth: number }
  walkable: (x: number, z: number) => boolean
  isPlan: boolean
}) {
  const defaultPosition = camera.position.clone()
  const defaultTarget = controls.target.clone()
  const defaultMaxDistance = controls.maxDistance
  const keys = new Set<string>()
  let view: DesktopCamera = "orbit"
  let yaw = 0
  let pitch = 0
  let pointer: { id: number; x: number; y: number } | undefined
  let pan = false
  const isWalking = () => view === "walk"
  const isTop = () => isPlan || view === "top"

  function syncControls() {
    controls.enabled = pan && !isWalking()
    controls.enableRotate = !isTop() && !isWalking()
  }

  function look() {
    const cosPitch = Math.cos(pitch)
    camera.lookAt(
      camera.position.x + Math.sin(yaw) * cosPitch,
      camera.position.y + Math.sin(pitch),
      camera.position.z - Math.cos(yaw) * cosPitch
    )
  }

  function fit() {
    controls.target.set(center[0], isTop() ? 0 : scope.height / 2, center[1])
    const diagonal = Math.hypot(scope.width, scope.depth, scope.height)
    const distance = isTop()
      ? fitDistance(scope.width, scope.depth, camera.aspect, camera.fov) +
        scope.height
      : fitDistance(diagonal, diagonal, camera.aspect, camera.fov)
    const direction = isTop()
      ? new THREE.Vector3(0, 1, 0.00001)
      : defaultPosition.clone().sub(defaultTarget)
    controls.maxDistance = Math.max(defaultMaxDistance, distance * 2)
    camera.far = Math.max(camera.far, distance * 3)
    camera.position.copy(controls.target).add(direction.setLength(distance))
    camera.updateProjectionMatrix()
    controls.update()
  }

  function reset() {
    camera.fov = view === "top" ? 20 : 40
    controls.maxDistance = defaultMaxDistance
    camera.updateProjectionMatrix()
    if (isWalking()) {
      const [x, z] = walkSpawn(spawn, walkable, bounds.width, bounds.depth)
      camera.position.set(x, 1.6, z)
      yaw = 0
      pitch = 0
      look()
    } else if (view === "top") {
      fit()
    } else {
      camera.position.copy(defaultPosition)
      controls.target.copy(defaultTarget)
      controls.update()
    }
  }

  function zoom(factor: number) {
    if (isWalking()) {
      camera.fov = zoomDistance(camera.fov, factor, 25, 70)
      camera.updateProjectionMatrix()
      return
    }
    const offset = camera.position.clone().sub(controls.target)
    offset.setLength(
      zoomDistance(
        offset.length(),
        factor,
        controls.minDistance,
        controls.maxDistance
      )
    )
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }

  function stopLook() {
    if (!pointer) return
    const id = pointer.id
    pointer = undefined
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function onPointerDown(event: PointerEvent) {
    if (!isWalking() || event.button !== 0 || !event.isPrimary) return
    viewport.focus({ preventScroll: true })
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    canvas.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent) {
    if (pointer?.id !== event.pointerId) return
    yaw += (event.clientX - pointer.x) * 0.004
    pitch = THREE.MathUtils.clamp(
      pitch - (event.clientY - pointer.y) * 0.004,
      -1.45,
      1.45
    )
    pointer.x = event.clientX
    pointer.y = event.clientY
    look()
  }

  function onPointerUp(event: PointerEvent) {
    if (pointer?.id === event.pointerId) stopLook()
  }

  function down(event: KeyboardEvent) {
    if (
      !isWalking() ||
      event.target !== viewport ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      document.querySelector(
        '[aria-modal="true"], [role="menu"]:not([data-hidden])'
      ) ||
      !walkDirections.some(({ codes }) =>
        codes.includes(event.code.toLowerCase())
      )
    )
      return
    event.preventDefault()
    event.stopPropagation()
    keys.add(event.code.toLowerCase())
  }

  function up(event: KeyboardEvent) {
    keys.delete(event.code.toLowerCase())
  }

  function clear() {
    keys.clear()
    stopLook()
  }

  const window = canvas.ownerDocument.defaultView
  viewport.addEventListener("keydown", down)
  viewport.addEventListener("blur", clear)
  window?.addEventListener("keyup", up)
  window?.addEventListener("blur", clear)
  canvas.addEventListener("pointerdown", onPointerDown, true)
  canvas.addEventListener("pointermove", onPointerMove, true)
  canvas.addEventListener("pointerup", onPointerUp, true)
  canvas.addEventListener("pointercancel", onPointerUp, true)
  canvas.addEventListener("lostpointercapture", onPointerUp)

  return {
    isWalking,
    setView(next: DesktopCamera) {
      if (view === next) return
      clear()
      view = next
      syncControls()
      reset()
    },
    enablePan(enabled: boolean) {
      pan = enabled
      syncControls()
    },
    perform(action: CameraAction) {
      if (action === "reset") reset()
      if (action === "fit") fit()
      if (action === "zoomIn" || action === "zoomOut")
        zoom(action === "zoomIn" ? 0.8 : 1.25)
    },
    zoom,
    update(seconds: number) {
      if (!isWalking() || !keys.size) return
      let strafe = 0
      let forward = 0
      for (const direction of walkDirections) {
        if (!direction.codes.some((code) => keys.has(code))) continue
        strafe += direction.strafe
        forward += direction.forward
      }
      const [x, z] = stepWalk(
        [camera.position.x, camera.position.z],
        yaw,
        [strafe, forward],
        seconds,
        walkable
      )
      camera.position.set(x, 1.6, z)
      look()
    },
    dispose() {
      clear()
      viewport.removeEventListener("keydown", down)
      viewport.removeEventListener("blur", clear)
      window?.removeEventListener("keyup", up)
      window?.removeEventListener("blur", clear)
      canvas.removeEventListener("pointerdown", onPointerDown, true)
      canvas.removeEventListener("pointermove", onPointerMove, true)
      canvas.removeEventListener("pointerup", onPointerUp, true)
      canvas.removeEventListener("pointercancel", onPointerUp, true)
      canvas.removeEventListener("lostpointercapture", onPointerUp)
    },
  }
}
