import { useState } from "react"
import { ChevronDown } from "lucide-react"
import { Type } from "@/components/kokoro/Type"
import { formatMeters } from "../format"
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
  const [expanded, setExpanded] = useState(false)
  const candidates = items.filter(
    (item) => roomIndex === null || roomForFurniture(rooms, item) === roomIndex
  )
  if (!candidates.length) return null

  const byName = new Map<string, Furniture[]>()
  for (const item of candidates) {
    const group = byName.get(item.name)
    if (group) group.push(item)
    else byName.set(item.name, [item])
  }
  function shortcut(item: Furniture) {
    const group = byName.get(item.name)!
    const number = group.length > 1 ? group.indexOf(item) + 1 : null
    const room = rooms[roomForFurniture(rooms, item)]?.name ?? "방 밖"
    const position = number
      ? `${room} 가로 ${formatMeters(item.x)} 세로 ${formatMeters(item.z)}`
      : room
    return (
      <button
        key={item.id}
        type="button"
        aria-label={
          number ? `${item.name} ${number}번 편집` : `${item.name} 편집`
        }
        aria-description={position}
        title={number ? position : undefined}
        onClick={() => onSelect(item.id)}
      >
        <FurnitureThumb
          catalogId={item.catalogId}
          category={item.category}
          color={item.color}
        />
        <Type variant="caption" maxLines={2}>
          {number && <strong>{number}번 </strong>}
          {item.name}
        </Type>
      </button>
    )
  }

  return (
    <div className="inspector-shortcuts" role="group" aria-label="편집할 가구">
      {candidates.slice(0, 3).map(shortcut)}
      {candidates.length > 3 && (
        <button
          type="button"
          className="shortcut-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Type variant="label">
            {expanded ? "접기" : `가구 ${candidates.length}개 모두 보기`}
          </Type>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
      {expanded && candidates.slice(3).map(shortcut)}
    </div>
  )
}
