import { Type } from "@/components/kokoro/Type"
import { roomForFurniture } from "../house-navigation"
import type { Furniture, RoomModel } from "../types"
import { FurnitureThumb } from "./FurnitureThumb"

export function FurnitureShortcuts({
  items,
  rooms,
  roomIndex,
  onSelect,
}: {
  items: Furniture[]
  rooms: RoomModel["rooms"]
  roomIndex: number | null
  onSelect: (id: string) => void
}) {
  const previews = items
    .filter(
      (item) =>
        roomIndex === null || roomForFurniture(rooms, item) === roomIndex
    )
    .slice(0, 3)
  if (previews.length === 0) return null

  return (
    <div className="inspector-shortcuts" role="group" aria-label="편집할 가구">
      {previews.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-label={`${item.name} 편집`}
          aria-description={
            rooms[roomForFurniture(rooms, item)]?.name ?? "방 밖"
          }
          onClick={() => onSelect(item.id)}
        >
          <FurnitureThumb
            catalogId={item.catalogId}
            category={item.category}
            color={item.color}
          />
          <Type variant="caption" maxLines={2}>
            {item.name}
          </Type>
        </button>
      ))}
    </div>
  )
}
