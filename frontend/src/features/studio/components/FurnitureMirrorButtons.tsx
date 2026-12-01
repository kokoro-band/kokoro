import { FlipHorizontal2, FlipVertical2 } from "lucide-react"
import type { Furniture } from "../types"

export function FurnitureMirrorButtons({
  item,
  onFlip,
  compact = false,
}: {
  item: Furniture
  onFlip: (axis: "flipX" | "flipZ") => void
  compact?: boolean
}) {
  return (
    [
      ["flipX", "좌우 반전", FlipHorizontal2],
      ["flipZ", "앞뒤 반전", FlipVertical2],
    ] as const
  ).map(([axis, label, Icon]) => (
    <button
      key={axis}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={Boolean(item[axis])}
      disabled={item.locked}
      onClick={() => onFlip(axis)}
    >
      <Icon size={16} aria-hidden />
      {!compact && label}
    </button>
  ))
}
