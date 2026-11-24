import * as THREE from "three"
import { catalog } from "./data"
import { makeFallbackModel } from "./furniture-fallback"
import { furnitureElevation } from "./furniture-models"
import { planFurnitureSymbol } from "./plan-view"
import type { Furniture, ViewMode } from "./types"

type Bounds = { width: number; depth: number }

export function makeFurnitureModel(
  item: Furniture,
  bounds: Bounds,
  mode: ViewMode,
  wallHeight: number
) {
  const group = new THREE.Group()
  const catalogItem = catalog.find((entry) => entry.id === item.catalogId)
  const fallback =
    mode === "2d"
      ? planFurnitureSymbol(item, catalogItem)
      : makeFallbackModel(item, catalogItem)
  if (catalogItem) {
    const box = new THREE.Box3().setFromObject(fallback)
    const center = box.getCenter(new THREE.Vector3())
    fallback.position.x = -center.x
    fallback.position.z = -center.z
  }
  group.add(fallback)
  group.position.y = furnitureElevation(catalogItem, wallHeight)
  group.userData.furnitureId = item.id
  placeFurnitureModel(group, item, bounds)
  return { group, catalogItem }
}

export function placeFurnitureModel(
  group: THREE.Group,
  item: Furniture,
  bounds: Bounds
) {
  group.position.x = item.x - bounds.width / 2
  group.position.z = item.z - bounds.depth / 2
  // Stored positive angles use the same X/Z axes as the placement validator.
  group.rotation.y = -THREE.MathUtils.degToRad(item.rotation)
}

export function disposeGroup(group: THREE.Group) {
  group.traverse((object) => {
    if (object.userData.sharedAsset) return
    if (object instanceof THREE.Sprite) {
      object.material.map?.dispose()
      object.material.dispose()
    }
    if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
      object.geometry.dispose()
      const materials = Array.isArray(object.material)
        ? object.material
        : [object.material]
      materials.forEach((material) => material.dispose())
    }
  })
}
