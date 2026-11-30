import { catalog } from "./data"
import type { CatalogItem, Furniture, FurnitureSize } from "./types"

declare const __KOKORO_MODEL_HEIGHTS__: Readonly<
  Record<string, number | undefined>
>

export function catalogModelHeight(item: CatalogItem): number | undefined {
  return __KOKORO_MODEL_HEIGHTS__[item.id]
}

/** All three axes have equal weight. Size differences are proportional and measured in metres. */
export function matchPhotoFurnitureModel(
  category: Furniture["category"],
  size: FurnitureSize
): CatalogItem | undefined {
  if (
    category === "기타" ||
    ![size.width, size.depth, size.height].every(
      (value) => Number.isFinite(value) && value > 0
    )
  )
    return undefined
  let closest: CatalogItem | undefined
  let bestScore = Infinity
  for (const item of catalog) {
    if (item.category !== category || !item.modelUrl) continue
    const height = catalogModelHeight(item)
    if (height === undefined) continue
    const score =
      Math.log(size.width / item.width) ** 2 +
      Math.log(size.depth / item.depth) ** 2 +
      Math.log(size.height / height) ** 2
    if (score < bestScore) {
      bestScore = score
      closest = item
    }
  }
  return closest
}
