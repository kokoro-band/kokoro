import { catalog } from "./data"
import type { Category } from "./types"

export type CatalogSort = "default" | "price-asc" | "price-desc"

function searchText(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .normalize("NFC")
    .toLowerCase()
}

export function searchCatalog(
  query: string,
  category: Category,
  sort: CatalogSort
) {
  const words = searchText(query).trim().split(/\s+/)
  const items = catalog.filter((item) => {
    if (category !== "전체" && item.category !== category) return false
    const article = item.commerce?.articleNumber ?? ""
    const searchable = searchText(
      `${item.name} ${item.category} ${item.description} ${item.commerce?.brand ?? ""} ${article} ${article.replace(/[.\s-]/g, "")}`
    )
    return words.every((word) => searchable.includes(word))
  })
  if (sort === "price-asc") items.sort((a, b) => a.price - b.price)
  if (sort === "price-desc") items.sort((a, b) => b.price - a.price)

  return items
}
