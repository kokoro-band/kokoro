import type { CatalogItem, Category } from "../studio/types"

export const catalogSorts = [
  { value: "recommended", label: "추천" },
  { value: "price-low", label: "가격 낮은순" },
  { value: "price-high", label: "가격 높은순" },
  { value: "smallest", label: "작은 크기순" },
] as const

export type CatalogSort = (typeof catalogSorts)[number]["value"]

function normalize(text: string) {
  return text.normalize("NFC").toLowerCase()
}

export function searchCatalog(items: CatalogItem[], query: string) {
  const tokens = normalize(query).trim().split(/\s+/).filter(Boolean)
  if (!tokens.length) return items
  return items.filter((item) => {
    const fields = [
      item.name,
      item.category,
      item.description,
      ...(item.tags ?? []),
    ].map(normalize)
    return tokens.every((token) =>
      fields.some((field) => field.includes(token))
    )
  })
}

export function orderCatalog(
  items: CatalogItem[],
  category: Category,
  sort: CatalogSort
) {
  const matched =
    category === "전체"
      ? items
      : items.filter((item) => item.category === category)
  switch (sort) {
    case "price-low":
      return matched.toSorted((a, b) => a.price - b.price)
    case "price-high":
      return matched.toSorted((a, b) => b.price - a.price)
    case "smallest":
      return matched.toSorted((a, b) => a.width * a.depth - b.width * b.depth)
    default:
      return matched
  }
}
