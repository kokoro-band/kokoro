import { useEffect, useRef, useState } from "react"
import * as THREE from "three"

export function PanoramaViewer({ url, label }: { url: string; label: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const element = host.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true })
    } catch {
      let active = true
      queueMicrotask(() => {
        if (active) setFailed(true)
      })
      return () => {
        active = false
      }
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 20)
    camera.rotation.order = "YXZ"
    const geometry = new THREE.SphereGeometry(10, 48, 24)
    const material = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      toneMapped: false,
    })
    const mesh = new THREE.Mesh(geometry, material)
    // SphereGeometry starts its longitude seam at -X. Align the image centre with -Z.
    mesh.rotation.y = Math.PI / 2
    geometry.scale(1, 1, -1)
    material.side = THREE.FrontSide
    scene.add(mesh)
    element.append(renderer.domElement)
    let disposed = false
    const texture = new THREE.TextureLoader().load(
      url,
      () => {
        if (!disposed) renderer.render(scene, camera)
      },
      undefined,
      () => {
        if (!disposed) setFailed(true)
      }
    )
    texture.colorSpace = THREE.SRGBColorSpace
    material.map = texture

    function look(dx: number, dy: number) {
      camera.rotation.y -= dx
      camera.rotation.x = THREE.MathUtils.clamp(
        camera.rotation.x - dy,
        -1.45,
        1.45
      )
      renderer.render(scene, camera)
    }

    function onKey(event: KeyboardEvent) {
      const step = 0.12
      switch (event.key) {
        case "ArrowLeft":
          look(-step, 0)
          break
        case "ArrowRight":
          look(step, 0)
          break
        case "ArrowUp":
          look(0, -step)
          break
        case "ArrowDown":
          look(0, step)
          break
        default:
          return
      }
      event.preventDefault()
      event.stopPropagation()
    }

    let drag: { id: number; x: number; y: number } | null = null
    function start(event: PointerEvent) {
      if (event.button !== 0 || drag) return
      element?.setPointerCapture(event.pointerId)
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
    }
    function move(event: PointerEvent) {
      if (drag?.id !== event.pointerId) return
      look((drag.x - event.clientX) * 0.005, (drag.y - event.clientY) * 0.005)
      drag = { ...drag, x: event.clientX, y: event.clientY }
    }
    function end(event: PointerEvent) {
      if (drag?.id === event.pointerId) drag = null
    }

    const observer = new ResizeObserver(() => {
      const width = Math.max(1, element.clientWidth)
      const height = Math.max(1, element.clientHeight)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
    })
    observer.observe(element)
    element.addEventListener("keydown", onKey)
    element.addEventListener("pointerdown", start)
    element.addEventListener("pointermove", move)
    element.addEventListener("pointerup", end)
    element.addEventListener("pointercancel", end)
    element.addEventListener("lostpointercapture", end)
    return () => {
      disposed = true
      observer.disconnect()
      element.removeEventListener("keydown", onKey)
      element.removeEventListener("pointerdown", start)
      element.removeEventListener("pointermove", move)
      element.removeEventListener("pointerup", end)
      element.removeEventListener("pointercancel", end)
      element.removeEventListener("lostpointercapture", end)
      renderer.domElement.remove()
      texture.dispose()
      geometry.dispose()
      material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    }
  }, [url])

  return (
    <>
      <div
        className="render-panorama"
        ref={host}
        hidden={failed}
        tabIndex={0}
        role="region"
        aria-label={`${label} 파노라마. 끌거나 방향키로 둘러보세요.`}
      />
      {failed ? (
        <img className="render-result" src={url} alt={label} />
      ) : (
        <p>끌거나 방향키로 둘러보세요.</p>
      )}
    </>
  )
}
