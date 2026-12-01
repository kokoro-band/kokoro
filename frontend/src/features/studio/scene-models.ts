import * as THREE from "three"
import { catalog } from "./data"
import { makeFallbackModel } from "./furniture-fallback"
import { planFurnitureSymbol } from "./plan-view"
import { matchPhotoFurnitureModel } from "./photo-furniture-model"
import { customFurnitureId, type Furniture, type ViewMode } from "./types"

type Bounds = { width: number; depth: number }

export function makeFurnitureModel(
  item: Furniture,
  bounds: Bounds,
  mode: ViewMode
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
  group.userData.furnitureId = item.id
  group.userData.floorCovering = catalogItem?.floorCovering
  placeFurnitureModel(group, item, bounds)
  if (item.catalogId === customFurnitureId && item.size) {
    const model = matchPhotoFurnitureModel(
      item.category,
      item.size,
      item.modelCatalogId
    )
    if (model) {
      const { width, depth, height } = item.size
      return {
        group,
        catalogItem: { ...model, width, depth, measuredHeight: height },
      }
    }
  }
  return { group, catalogItem }
}

export function placeFurnitureModel(
  group: THREE.Group,
  item: Furniture,
  bounds: Bounds
) {
  group.position.set(item.x - bounds.width / 2, 0, item.z - bounds.depth / 2)
  // Stored positive angles use the same X/Z axes as the placement validator.
  group.rotation.y = -THREE.MathUtils.degToRad(item.rotation)
  group.scale.set(item.flipX ? -1 : 1, 1, item.flipZ ? -1 : 1)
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
