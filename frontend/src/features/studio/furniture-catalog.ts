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

function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0
}

function productPage(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return false
  const url = new URL(value)
  return url.protocol === "https:" && !url.username && !url.password
}

function validDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const time = Date.parse(value)
  return (
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
  )
}

function checkRetailProduct(
  item: Record<string, unknown>,
  products: Set<string>
) {
  const product = record(item.commerce)
  const origin = record(item.provenance)
  if (
    !nonempty(product.brand) ||
    !nonempty(product.articleNumber) ||
    typeof product.height !== "number" ||
    !Number.isFinite(product.height) ||
    product.height <= 0 ||
    !productPage(product.manufacturerUrl) ||
    !validDate(product.priceObservedOn) ||
    origin.dimensionKind !== "manufacturer" ||
    origin.priceKind !== "retail-snapshot" ||
    !Array.isArray(product.offers) ||
    !product.offers.length ||
    !product.offers.every((value: unknown) => {
      const offer = record(value)
      return (
        nonempty(offer.store) &&
        productPage(offer.url) &&
        offer.evidence === "product-page"
      )
    })
  )
    throw new Error("상품 출처나 규격을 확인할 수 없습니다.")
  const key =
    product.brand.trim().toLowerCase() +
    ":" +
    product.articleNumber.replace(/[.\s-]/g, "").toLowerCase()
  if (key.endsWith(":") || products.has(key))
    throw new Error("중복된 가구 상품 번호입니다.")
  products.add(key)
}

export function parseFurnitureCatalog(value: unknown): CatalogItem[] {
  const source = record(value)
  if (
    source.version !== 1 ||
    source.unit !== "m" ||
    (source.priceKind !== "example" && source.priceKind !== "mixed") ||
    source.currency !== "KRW" ||
    !Array.isArray(source.items) ||
    source.items.length === 0
  ) {
    throw new Error("지원하지 않는 가구 규격 형식입니다.")
  }
  const ids = new Set<string>()
  const products = new Set<string>()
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
      (item.floorCovering !== undefined &&
        item.floorCovering !== "rectangular" &&
        item.floorCovering !== "round") ||
      (item.floorCovering === "round" && item.width !== item.depth) ||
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
    if (item.commerce !== undefined) checkRetailProduct(item, products)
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
