import { FilePenLine } from "lucide-react"
import type { Point2 } from "../types"
import type { roomOutlineDrawing } from "../house-navigation"
import "./room-choices.css"

export function RoomOutlineThumb({
  drawing,
  highlight,
}: {
  drawing?: ReturnType<typeof roomOutlineDrawing>
  highlight?: Point2[]
}) {
  if (!drawing)
    return (
      <span className="room-outline-empty" aria-hidden="true">
        <FilePenLine size={16} aria-hidden="true" />
        <span>빈 도면</span>
      </span>
    )
  return (
    <span className="room-outline-thumb" aria-hidden="true">
      <svg viewBox={drawing.viewBox} focusable="false">
        <path d={drawing.outline} />
        {highlight && <polygon points={highlight.join(" ")} />}
        <path className="room-outline-walls" d={drawing.walls} />
      </svg>
    </span>
  )
}
