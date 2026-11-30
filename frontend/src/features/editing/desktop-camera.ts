import * as THREE from "three"
import type { OrbitControls } from "three/addons/controls/OrbitControls.js"
import type { Point2 } from "../studio/types"
import {
  defaultWalkLens,
  fitDistance,
  maxEyeHeightCm,
  maxWalkFov,
  minEyeHeightCm,
  minWalkFov,
  type WalkLens,
  stepWalk,
  zoomDistance,
  type DesktopCamera,
} from "./camera-math"

const walkDirections = [
  { codes: ["keya", "arrowleft"], strafe: -1, forward: 0 },
  { codes: ["keyd", "arrowright"], strafe: 1, forward: 0 },
  { codes: ["keyw", "arrowup"], strafe: 0, forward: 1 },
  { codes: ["keys", "arrowdown"], strafe: 0, forward: -1 },
]

export type WalkPose = { x: number; z: number; yaw: number; pitch: number }

export function createDesktopCamera({
  camera,
  controls,
  canvas,
  viewport,
  center,
  findSpawn,
  scope,
  walkable,
  restoreOrbit,
  onNoSpace,
  onWalkFovChange,
  initialWalkPose,
}: {
  camera: THREE.PerspectiveCamera
  controls: OrbitControls
  canvas: HTMLCanvasElement
  viewport: HTMLElement
  center: Point2
  findSpawn: () => Point2 | null
  scope: { width: number; depth: number; height: number }
  walkable: (x: number, z: number) => boolean
  restoreOrbit: () => void
  onNoSpace: () => void
  onWalkFovChange?: (fov: number) => void
  initialWalkPose?: WalkPose
}) {
  const defaultMaxDistance = controls.maxDistance
  const keys = new Set<string>()
  let view: DesktopCamera = "orbit"
  let lens = defaultWalkLens
  let yaw = 0
  let pitch = 0
  let pointer: { id: number; x: number; y: number } | undefined
  let pan = false
  const isWalking = () => view === "walk"
  const isTop = () => view === "top"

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
    controls.target.set(center[0], 0, center[1])
    const distance =
      fitDistance(scope.width, scope.depth, camera.aspect, camera.fov) +
      scope.height
    const direction = new THREE.Vector3(0, 1, 0.00001)
    controls.maxDistance = Math.max(defaultMaxDistance, distance * 2)
    camera.far = Math.max(camera.far, distance * 3)
    camera.position.copy(controls.target).add(direction.setLength(distance))
    camera.updateProjectionMatrix()
    controls.update()
  }

  function setWalkLens(next: WalkLens) {
    lens = {
      heightCm: THREE.MathUtils.clamp(
        next.heightCm,
        minEyeHeightCm,
        maxEyeHeightCm(scope.height)
      ),
      fov: THREE.MathUtils.clamp(next.fov, minWalkFov, maxWalkFov),
    }
    if (!isWalking()) return
    camera.position.y = lens.heightCm / 100
    camera.fov = lens.fov
    camera.updateProjectionMatrix()
  }

  function reset(pose?: WalkPose) {
    camera.fov = view === "top" ? 20 : isWalking() ? lens.fov : 40
    controls.maxDistance = defaultMaxDistance
    camera.updateProjectionMatrix()
    if (isWalking()) {
      const restored = pose && walkable(pose.x, pose.z) ? pose : undefined
      const point = restored ? [restored.x, restored.z] : findSpawn()
      if (!point) {
        onNoSpace()
        return
      }
      camera.position.set(point[0], lens.heightCm / 100, point[1])
      yaw = restored?.yaw ?? 0
      pitch = restored?.pitch ?? -0.16
      look()
    } else if (view === "top") {
      fit()
    } else {
      restoreOrbit()
    }
  }

  function zoom(factor: number) {
    if (isWalking()) {
      const fov = Math.round(
        zoomDistance(camera.fov, factor, minWalkFov, maxWalkFov)
      )
      setWalkLens({ ...lens, fov })
      onWalkFovChange?.(fov)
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

  function move(strafe: number, forward: number, seconds: number) {
    if (!isWalking()) return
    const [x, z] = stepWalk(
      [camera.position.x, camera.position.z],
      yaw,
      [strafe, forward],
      seconds,
      walkable
    )
    camera.position.set(x, lens.heightCm / 100, z)
    look()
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
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      document.querySelector(
        '[aria-modal="true"], [role="menu"]:not([data-hidden])'
      ) ||
      !(
        ["keyq", "keye"].includes(event.code.toLowerCase()) ||
        walkDirections.some(({ codes }) =>
          codes.includes(event.code.toLowerCase())
        )
      )
    )
      return
    if (event.target !== viewport) {
      // Native camera controls own their arrow keys without moving selected furniture.
      if (
        event.target instanceof Element &&
        event.target.closest("button, select")
      )
        event.stopPropagation()
      return
    }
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
    setWalkLens,
    walkPose(): WalkPose | undefined {
      if (isWalking())
        return { x: camera.position.x, z: camera.position.z, yaw, pitch }
    },
    setView(next: DesktopCamera) {
      if (view === next) return
      clear()
      view = next
      syncControls()
      reset(initialWalkPose)
      initialWalkPose = undefined
    },
    enablePan(enabled: boolean) {
      pan = enabled
      syncControls()
    },
    isTop,
    fit() {
      reset()
    },
    step(forward: 1 | -1) {
      move(0, forward, 0.25)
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
      yaw +=
        ((keys.has("keye") ? 1 : 0) - (keys.has("keyq") ? 1 : 0)) *
        seconds *
        1.6
      move(strafe, forward, seconds)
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
