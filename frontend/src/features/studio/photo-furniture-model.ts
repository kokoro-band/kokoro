import { catalog } from "./data"
import type { CatalogItem, Furniture, FurnitureSize } from "./types"

declare const __KOKORO_MODEL_HEIGHTS__: Readonly<
  Record<string, number | undefined>
>

export function catalogModelHeight(item: CatalogItem): number | undefined {
  return __KOKORO_MODEL_HEIGHTS__[item.id]
}

/** All three axes have equal weight. Size differences are proportional and measured in metres. */
export function rankPhotoFurnitureModels(
  category: Furniture["category"],
  size: FurnitureSize
): CatalogItem[] {
  if (
    category === "기타" ||
    ![size.width, size.depth, size.height].every(
      (value) => Number.isFinite(value) && value > 0
    )
  )
    return []
  const candidates: { item: CatalogItem; score: number }[] = []
  for (const item of catalog) {
    if (item.category !== category || !item.modelUrl) continue
    const height = catalogModelHeight(item)
    if (height === undefined) continue
    candidates.push({
      item,
      score:
        Math.log(size.width / item.width) ** 2 +
        Math.log(size.depth / item.depth) ** 2 +
        Math.log(size.height / height) ** 2,
    })
  }
  return candidates.sort((a, b) => a.score - b.score).map(({ item }) => item)
}

export function matchPhotoFurnitureModel(
  category: Furniture["category"],
  size: FurnitureSize,
  modelCatalogId?: string
): CatalogItem | undefined {
  const candidates = rankPhotoFurnitureModels(category, size)
  return candidates.find((item) => item.id === modelCatalogId) ?? candidates[0]
}
