import { ChevronRight } from "lucide-react"

import { Type } from "@/components/kokoro/Type"
import { formatPrice } from "../format"
import { furniturePrice, roomArea, roomForFurniture } from "../house-navigation"
import type { Furniture, RoomModel } from "../types"
import "./room-choices.css"

export function RoomChoices({
  model,
  furniture,
  onEnter,
}: {
  model: RoomModel
  furniture: Furniture[]
  onEnter: (index: number) => void
}) {
  const choices = model.rooms.map((room, index) => ({
    room,
    index,
    area: roomArea(room),
    count: 0,
    cost: 0,
  }))
  for (const item of furniture) {
    const choice = choices[roomForFurniture(model.rooms, item)]
    if (choice) {
      choice.count += 1
      choice.cost += furniturePrice(item)
    }
  }
  choices.sort((a, b) => b.area - a.area)
  const { width, depth } = model.bounds
  const walls = model.walls
    .map(({ a, b }) => `M${a.join(",")}L${b.join(",")}`)
    .join(" ")

  return (
    <ul
      className="room-list room-choices"
      aria-label="면적이 넓은 순으로 정렬한 방"
    >
      {choices.map(({ room, index, area, count, cost }) => {
        const occupancy = count
          ? `가구 ${count}개 · ${formatPrice(cost)}`
          : "비어 있어요"
        const size = `${area.toFixed(1)} m²`
        return (
          <li key={index}>
            <button
              type="button"
              aria-label={`${room.name} ${occupancy}`}
              aria-description={`면적 ${size}`}
              onClick={() => onEnter(index)}
            >
              <span className="room-outline-thumb" aria-hidden="true">
                <svg viewBox={`-0.3 -0.3 ${width + 0.6} ${depth + 0.6}`}>
                  <path d={`M ${model.outline.join(" L ")} Z`} />
                  <polygon points={room.polygon.join(" ")} />
                  <path className="room-outline-walls" d={walls} />
                </svg>
              </span>
              <span className="room-choice-details">
                <span className="room-choice-title">
                  <Type variant="heading">{room.name}</Type>
                  <Type variant="caption" numeric>
                    {size}
                  </Type>
                </span>
                <Type variant="caption" numeric>
                  {occupancy}
                </Type>
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        )
      })}
    </ul>
  )
}
