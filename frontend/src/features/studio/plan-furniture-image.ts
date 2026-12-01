import * as THREE from "three"
import type { CatalogItem } from "./types"

const loader = new THREE.TextureLoader()
const images = new Map<string, Promise<PlanImage>>()
const alphaThreshold = 0.12

type PlanImage = {
  texture: THREE.Texture
  mask: { width: number; height: number; painted: Uint8Array }
}

function loadPlanImage(id: string) {
  const cached = images.get(id)
  if (cached) return cached
  const pending = loader
    .loadAsync(`${import.meta.env.BASE_URL}models/plan/${id}.webp`)
    .then((texture) => {
      try {
        const image = texture.image as HTMLImageElement
        const canvas = document.createElement("canvas")
        canvas.width = image.width
        canvas.height = image.height
        const context = canvas.getContext("2d")
        if (!context) throw new Error("Plan image canvas unavailable")
        context.drawImage(image, 0, 0)
        const { width, height, data } = context.getImageData(
          0,
          0,
          canvas.width,
          canvas.height
        )
        // One bit per original texel preserves thin rails and the gaps between them.
        const painted = new Uint8Array(Math.ceil((width * height) / 8))
        for (let i = 0; i < width * height; i++) {
          if (data[i * 4 + 3] >= 255 * alphaThreshold)
            painted[i >> 3] |= 1 << (i & 7)
        }
        texture.colorSpace = THREE.SRGBColorSpace
        return { texture, mask: { width, height, painted } }
      } catch (error) {
        texture.dispose()
        throw error
      }
    })
    .catch((error: unknown) => {
      images.delete(id)
      throw error
    })
  images.set(id, pending)
  return pending
}

export async function upgradePlanFurniture(
  group: THREE.Group,
  item: CatalogItem,
  isCurrent: () => boolean,
  dispose: (fallback: THREE.Group) => void,
  onLoaded: () => void
) {
  try {
    const { texture, mask } = await loadPlanImage(item.id)
    if (!isCurrent()) return false
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(item.width, item.depth),
      new THREE.MeshBasicMaterial({
        map: texture,
        alphaTest: alphaThreshold,
        transparent: true,
        toneMapped: false,
      })
    )
    plane.position.y = item.floorCovering ? 0.02 : 0.04
    plane.rotation.x = -Math.PI / 2
    plane.raycast = function hitPaintedPixels(ray, hits) {
      const start = hits.length
      THREE.Mesh.prototype.raycast.call(this, ray, hits)
      for (let i = hits.length - 1; i >= start; i--) {
        const uv = hits[i].uv!
        const x = Math.min(
          mask.width - 1,
          Math.max(0, Math.floor(uv.x * mask.width))
        )
        const y = Math.min(
          mask.height - 1,
          Math.max(0, Math.floor((1 - uv.y) * mask.height))
        )
        const index = y * mask.width + x
        if (!(mask.painted[index >> 3] & (1 << (index & 7)))) hits.splice(i, 1)
      }
    }
    const fallback = group.children[0] as THREE.Group
    group.remove(fallback)
    dispose(fallback)
    group.add(plane)
    onLoaded()
    return true
  } catch {
    return false
  }
}
