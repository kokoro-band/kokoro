import { catalog } from "./data"
import type { CatalogItem, Furniture } from "./types"

const catalogType = (id: string) => `application/x-kokoro-catalog-${id}`

export function startCatalogDrag(transfer: DataTransfer, id: string) {
  transfer.effectAllowed = "copy"
  transfer.setData(catalogType(id), id)
}

// During dragover browsers expose the types but protect the payload until drop.
export function draggedCatalogItem(
  transfer: DataTransfer,
  dropping = false
): CatalogItem | undefined {
  const item = catalog.find((entry) =>
    transfer.types.includes(catalogType(entry.id))
  )
  if (dropping && item && transfer.getData(catalogType(item.id)) !== item.id)
    return undefined
  return item
}

export type CatalogPlacement = {
  canPlace: (item: Furniture) => boolean
  place: (item: Furniture) => void
}
