import * as THREE from "three"
import { draggedCatalogItem, type CatalogPlacement } from "./catalog-drag"
import { makeFurniture } from "./project-api"
import type { Furniture, Point2 } from "./types"

export function bindCatalogDrop(
  canvas: HTMLCanvasElement,
  scene: THREE.Scene,
  bounds: { width: number; depth: number },
  pointAt: (event: DragEvent) => Point2 | null,
  placement: () => CatalogPlacement | undefined
) {
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0.46,
    depthTest: false,
    depthWrite: false,
  })
  const footprint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
  footprint.rotation.x = -Math.PI / 2
  footprint.renderOrder = 100
  footprint.visible = false
  scene.add(footprint)
  const hint = document.createElement("span")
  hint.className = "catalog-drop-hint"
  hint.setAttribute("role", "status")
  hint.hidden = true
  canvas.after(hint)
  let candidate: Furniture | undefined

  function clear() {
    candidate = undefined
    footprint.visible = false
    hint.hidden = true
  }

  function handle(event: DragEvent) {
    const transfer = event.dataTransfer
    const editing = placement()
    if (!transfer || !editing) return
    const dropping = event.type === "drop"
    const entry = draggedCatalogItem(transfer, dropping)
    if (!entry) {
      clear()
      return
    }
    event.preventDefault()
    const hit = pointAt(event)
    if (!hit) {
      transfer.dropEffect = "none"
      clear()
      return
    }
    if (candidate?.catalogId !== entry.id) candidate = makeFurniture(entry.id)
    const x = Math.round((hit[0] + bounds.width / 2) * 100) / 100
    const z = Math.round((hit[1] + bounds.depth / 2) * 100) / 100
    const item = { ...candidate, x, z }
    if (dropping) {
      clear()
      editing.place(item)
      return
    }
    const allowed = editing.canPlace(item)
    transfer.dropEffect = allowed ? "copy" : "none"
    footprint.scale.set(entry.width, entry.depth, 1)
    footprint.position.set(x - bounds.width / 2, 0.04, z - bounds.depth / 2)
    material.color.setHex(allowed ? 0x137969 : 0xbd3b35)
    footprint.visible = true
    const message = allowed ? `${entry.name} 놓기` : "이 자리에 놓을 수 없어요"
    if (hint.textContent !== message) hint.textContent = message
    hint.hidden = false
  }

  canvas.addEventListener("dragover", handle)
  canvas.addEventListener("drop", handle)
  canvas.addEventListener("dragleave", clear)
  const doc = canvas.ownerDocument
  doc.addEventListener("dragend", clear)
  return () => {
    canvas.removeEventListener("dragover", handle)
    canvas.removeEventListener("drop", handle)
    canvas.removeEventListener("dragleave", clear)
    doc.removeEventListener("dragend", clear)
    hint.remove()
    scene.remove(footprint)
    footprint.geometry.dispose()
    material.dispose()
  }
}
