import { useEffect, useRef } from "react"
import * as THREE from "three"

export function Panorama({ url, name }: { url: string; name: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(
    function mountPanorama() {
      const target = host.current
      if (!target) return
      let renderer: THREE.WebGLRenderer
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true })
      } catch {
        return
      }
      let alive = true,
        yaw = 0,
        pitch = 0
      let drag: { id: number; x: number; y: number } | undefined
      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 10)
      function draw() {
        if (!target?.clientWidth || !target.clientHeight) return
        renderer.setSize(target.clientWidth, target.clientHeight, false)
        camera.aspect = target.clientWidth / target.clientHeight
        camera.updateProjectionMatrix()
        camera.lookAt(
          Math.sin(yaw) * Math.cos(pitch),
          Math.sin(pitch),
          -Math.cos(yaw) * Math.cos(pitch)
        )
        renderer.render(scene, camera)
      }
      function rotate(x: number, y: number) {
        yaw += x
        pitch = THREE.MathUtils.clamp(pitch + y, -1.4, 1.4)
        draw()
      }
      const down = (e: PointerEvent) => {
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
        target!.setPointerCapture(e.pointerId)
      }
      const move = (e: PointerEvent) => {
        if (!drag || drag.id !== e.pointerId) return
        rotate((drag.x - e.clientX) * 0.006, (e.clientY - drag.y) * 0.006)
        drag.x = e.clientX
        drag.y = e.clientY
      }
      const end = () => {
        drag = undefined
      }
      const key = (e: KeyboardEvent) => {
        const delta: Record<string, [number, number]> = {
          ArrowLeft: [-0.15, 0],
          ArrowRight: [0.15, 0],
          ArrowUp: [0, 0.15],
          ArrowDown: [0, -0.15],
        }
        if (delta[e.key]) {
          e.preventDefault()
          e.stopPropagation()
          rotate(...delta[e.key])
        }
      }
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
      target.appendChild(renderer.domElement)
      const texture = new THREE.TextureLoader().load(
        url,
        (t) => {
          if (!alive) return
          t.colorSpace = THREE.SRGBColorSpace
          t.mapping = THREE.EquirectangularReflectionMapping
          scene.background = t
          draw()
        },
        undefined,
        () => {
          if (alive) renderer.domElement.hidden = true
        }
      )
      const observer = new ResizeObserver(draw)
      observer.observe(target)
      target.addEventListener("keydown", key)
      target.addEventListener("pointerdown", down)
      target.addEventListener("pointermove", move)
      target.addEventListener("pointerup", end)
      target.addEventListener("lostpointercapture", end)
      return () => {
        alive = false
        observer.disconnect()
        target.removeEventListener("keydown", key)
        target.removeEventListener("pointerdown", down)
        target.removeEventListener("pointermove", move)
        target.removeEventListener("pointerup", end)
        target.removeEventListener("lostpointercapture", end)
        renderer.domElement.remove()
        texture.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
      }
    },
    [url]
  )
  return (
    <div
      className="shot-panorama"
      ref={host}
      tabIndex={0}
      role="region"
      aria-label="360° 파노라마. 드래그하거나 방향키를 눌러 둘러보기"
    >
      <img src={url} alt={name} />
    </div>
  )
}
