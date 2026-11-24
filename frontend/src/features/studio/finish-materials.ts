import * as THREE from "three"

import type { FinishItem } from "./types"

const textureSize = 256

function seeded(text: string) {
  let state = 2166136261
  for (const char of text)
    state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function shade(color: string, lightness: number) {
  return `#${new THREE.Color(color).offsetHSL(0, 0, lightness).getHexString()}`
}

function drawPattern(
  context: CanvasRenderingContext2D,
  item: FinishItem,
  type: NonNullable<FinishItem["pattern"]>["type"]
) {
  const size = textureSize
  const random = seeded(item.id)
  const jitter = () => (random() - 0.5) * 0.08
  context.fillStyle = item.color
  context.fillRect(0, 0, size, size)
  const seam = shade(item.color, -0.18)

  if (type === "planks") {
    const rows = 4
    const height = size / rows
    for (let row = 0; row < rows; row++) {
      const offset = (row % 2) * (size / 2) + (row % 3) * (size / 6)
      for (let start = -size; start < size; start += size / 2) {
        const x = start + offset
        context.fillStyle = shade(item.color, jitter())
        context.fillRect(x, row * height, size / 2, height)
        context.fillRect(x + size, row * height, size / 2, height)
        context.fillStyle = seam
        context.fillRect(x, row * height, 2, height)
        context.fillRect(x + size, row * height, 2, height)
      }
      context.strokeStyle = shade(item.color, -0.06)
      context.lineWidth = 1
      for (let line = 0; line < 3; line++) {
        const y = row * height + 6 + random() * (height - 12)
        context.beginPath()
        context.moveTo(0, y)
        context.bezierCurveTo(size / 3, y + 3, (size * 2) / 3, y - 3, size, y)
        context.stroke()
      }
      context.fillStyle = seam
      context.fillRect(0, row * height, size, 2)
    }
  } else if (type === "tiles") {
    // One tile per repeat with grout on two edges, so the seams tile cleanly.
    context.fillStyle = shade(item.color, jitter() / 2)
    context.fillRect(3, 3, size - 3, size - 3)
    context.fillStyle = shade(item.color, -0.12)
    context.fillRect(0, 0, size, 3)
    context.fillRect(0, 0, 3, size)
  } else if (type === "herringbone") {
    // Staircases of 2u×u boards on the lattice (u,u) and (−2u,2u); with
    const u = size / 4
    for (let k = -8; k <= 8; k++) {
      for (let m = -4; m <= 4; m++) {
        const x = k * u - 2 * m * u
        const y = k * u + 2 * m * u
        context.fillStyle = shade(item.color, jitter())
        context.fillRect(x, y, 2 * u, u)
        context.fillStyle = shade(item.color, jitter())
        context.fillRect(x, y + u, u, 2 * u)
        context.strokeStyle = seam
        context.lineWidth = 1.5
        context.strokeRect(x, y, 2 * u, u)
        context.strokeRect(x, y + u, u, 2 * u)
      }
    }
  } else {
    for (let index = 0; index < 1800; index++) {
      context.fillStyle = shade(item.color, (random() - 0.5) * 0.12)
      const dot = 1 + random() * 2
      context.fillRect(random() * size, random() * size, dot, dot)
    }
  }
}

/**
 * One material per finish for a room build. Patterned finishes get a
 * CanvasTexture whose UVs are in meters, so `repeat = 1 / scale` keeps the
 * pattern at the same world size on every floor and wall. The texture is
 * disposed together with its material.
 */
export function createFinishMaterials() {
  const cache = new Map<string, THREE.MeshStandardMaterial>()
  return function finishMaterial(item: FinishItem) {
    const cached = cache.get(item.id)
    if (cached) return cached
    const material = new THREE.MeshStandardMaterial({
      color: item.color,
      roughness: item.roughness,
      metalness: item.metalness,
    })
    const pattern = item.pattern
    const canvas =
      pattern && typeof document !== "undefined"
        ? document.createElement("canvas")
        : null
    const context = canvas?.getContext("2d")
    if (pattern && canvas && context) {
      canvas.width = textureSize
      canvas.height = textureSize
      drawPattern(context, item, pattern.type)
      const texture = new THREE.CanvasTexture(canvas)
      texture.colorSpace = THREE.SRGBColorSpace
      texture.wrapS = THREE.RepeatWrapping
      texture.wrapT = THREE.RepeatWrapping
      texture.repeat.set(1 / pattern.scale, 1 / pattern.scale)
      texture.anisotropy = 4
      material.map = texture
      material.color.set("#FFFFFF")
      material.addEventListener("dispose", function disposeTexture() {
        texture.dispose()
        material.removeEventListener("dispose", disposeTexture)
      })
    }
    material.userData.finishId = item.id
    cache.set(item.id, material)
    return material
  }
}
