import * as THREE from "three"
import type { CatalogItem } from "./types"

const loader = new THREE.TextureLoader()
const images = new Map<string, Promise<PlanImage>>()
const alphaThreshold = 0.12

type PlanImage = {
  texture: THREE.Texture
  mask: ImageData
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
        // A small shared alpha mask keeps clear corners and gaps click-through.
        const scale = 96 / Math.max(image.width, image.height)
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext("2d")
        if (!context) throw new Error("Plan image canvas unavailable")
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        texture.colorSpace = THREE.SRGBColorSpace
        return {
          texture,
          mask: context.getImageData(0, 0, canvas.width, canvas.height),
        }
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
        if (mask.data[(y * mask.width + x) * 4 + 3] < 255 * alphaThreshold)
          hits.splice(i, 1)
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
