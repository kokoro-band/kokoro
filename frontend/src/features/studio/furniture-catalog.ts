import {
  furnitureCategories,
  furniturePlacements,
  type CatalogItem,
} from "./types"

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const colorPattern = /^#[0-9a-fA-F]{6}$/
export const validVariantId = (value: unknown): value is string =>
  typeof value === "string" && value.length <= 100 && idPattern.test(value)

const legacyHeights = new Map([
  ["sofa-cloud", 0.98],
  ["sofa-moss", 0.98],
  ["table-oak", 0.52],
  ["table-white", 0.64],
  ["chair-shell", 1.055],
  ["chair-sand", 1.055],
  ["plant-olive", 1.425],
  ["lamp-arc", 1.625],
])

export function furnitureHeight(item: CatalogItem) {
  return item.height ?? legacyHeights.get(item.id) ?? 1
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("가구 규격은 객체여야 합니다.")
  }
  return value as Record<string, unknown>
}

export function parseFurnitureCatalog(value: unknown): CatalogItem[] {
  const source = record(value)
  if (
    source.version !== 1 ||
    source.unit !== "m" ||
    source.priceKind !== "example" ||
    source.currency !== "KRW" ||
    !Array.isArray(source.items) ||
    source.items.length === 0
  ) {
    throw new Error("지원하지 않는 가구 규격 형식입니다.")
  }
  const ids = new Set<string>()
  return source.items.map((value) => {
    const item = record(value)
    for (const field of ["id", "name", "description"]) {
      if (typeof item[field] !== "string" || !item[field].trim()) {
        throw new Error(`가구 ${field}가 비어 있습니다.`)
      }
    }
    const id = item.id as string
    if (!idPattern.test(id) || ids.has(id)) {
      throw new Error(`중복되거나 잘못된 가구 ID: ${id}`)
    }
    ids.add(id)
    for (const field of item.height === undefined
      ? ["width", "depth"]
      : ["width", "depth", "height"]) {
      if (
        typeof item[field] !== "number" ||
        !Number.isFinite(item[field]) ||
        item[field] <= 0
      ) {
        throw new Error(`가구 ${id}의 ${field}는 양수여야 합니다.`)
      }
    }
    if (
      typeof item.category !== "string" ||
      !furnitureCategories.some((category) => category === item.category) ||
      typeof item.color !== "string" ||
      !colorPattern.test(item.color) ||
      typeof item.price !== "number" ||
      !Number.isSafeInteger(item.price) ||
      item.price < 0 ||
      (item.modelUrl !== undefined &&
        (typeof item.modelUrl !== "string" ||
          !/^\/models\/[a-z0-9-]+\.glb$/.test(item.modelUrl)))
    ) {
      throw new Error(`가구 ${id}의 표시 정보가 올바르지 않습니다.`)
    }
    if (
      item.placement !== undefined &&
      !furniturePlacements.some((placement) => placement === item.placement)
    ) {
      throw new Error(`가구 ${id}의 설치 위치가 올바르지 않습니다.`)
    }
    if (
      item.tags !== undefined &&
      (!Array.isArray(item.tags) ||
        item.tags.some((tag) => typeof tag !== "string" || !tag.trim()))
    ) {
      throw new Error(`가구 ${id}의 태그가 올바르지 않습니다.`)
    }
    if (item.variants !== undefined) {
      if (!Array.isArray(item.variants))
        throw new Error(`가구 ${id}의 변형 목록이 올바르지 않습니다.`)
      const variants = new Set<unknown>()
      for (const entry of item.variants) {
        const variant = record(entry)
        if (
          !validVariantId(variant.id) ||
          variants.has(variant.id) ||
          typeof variant.name !== "string" ||
          !variant.name.trim() ||
          typeof variant.color !== "string" ||
          !colorPattern.test(variant.color)
        ) {
          throw new Error(`가구 ${id}의 변형이 올바르지 않습니다.`)
        }
        variants.add(variant.id)
      }
    }
    return { ...item } as CatalogItem
  })
}
