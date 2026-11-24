import { furnitureSize } from "@/features/studio/data"
import { containsPoint, roomCenter } from "@/features/studio/house-navigation"
import type {
  Furniture,
  Opening,
  RoomModel,
  Wall,
} from "@/features/studio/types"

const wallColor = "var(--seed-color-fg-neutral, #493e36)"
const detailColor = "var(--seed-color-fg-neutral-muted, #786a60)"
const roomFills = [
  "var(--seed-color-bg-layer-default, #fbf6ee)",
  "var(--seed-color-bg-layer-neutral-weak, #f2e8dc)",
  "var(--seed-color-bg-layer-neutral-muted, #eae3da)",
]

function WallDrawing({
  wall,
  openings,
  outline,
}: {
  wall: Wall
  openings: Opening[]
  outline: RoomModel["outline"]
}) {
  const { a, b, thickness } = wall
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const length = Math.hypot(dx, dz)
  const angle = (Math.atan2(dz, dx) * 180) / Math.PI

  const cuts = openings.toSorted((left, right) => left.from - right.from)
  let cursor = 0
  const sections = []
  for (const opening of cuts) {
    sections.push({ ...opening, solidFrom: cursor })
    cursor = Math.max(cursor, opening.to)
  }
  return (
    <g transform={`translate(${a.join(" ")}) rotate(${angle})`}>
      {sections.map(({ id, from, to, type, solidFrom }) => {
        const span = to - from
        const mid = (from + to) / 2
        const inward = containsPoint(
          outline,
          a[0] + (dx * mid - dz * thickness) / length,
          a[1] + (dz * mid + dx * thickness) / length
        )
        const swing = inward ? span : -span
        return (
          <g key={id}>
            {from > solidFrom && (
              <line
                x1={solidFrom}
                x2={from}
                y1={0}
                y2={0}
                stroke={wallColor}
                strokeWidth={thickness}
              />
            )}
            {type === "door" ? (
              <path
                d={`M ${from} ${swing} L ${from} 0 M ${to} 0 A ${span} ${span} 0 0 ${inward ? 1 : 0} ${from} ${swing}`}
                fill="none"
                stroke={detailColor}
                strokeWidth={thickness / 5}
              />
            ) : (
              [-1, 1].map((side) => {
                const y = side * thickness * 0.27
                return (
                  <line
                    key={side}
                    x1={from}
                    x2={to}
                    y1={y}
                    y2={y}
                    stroke={detailColor}
                    strokeWidth={thickness / 4}
                  />
                )
              })
            )}
          </g>
        )
      })}
      {length > cursor && (
        <line
          x1={cursor}
          x2={length}
          y1={0}
          y2={0}
          stroke={wallColor}
          strokeWidth={thickness}
        />
      )}
    </g>
  )
}

export function PlanThumbnail({
  room,
  furniture,
  title,
  size,
}: {
  room: RoomModel | undefined
  furniture: readonly Furniture[]
  title?: string
  size?: number
}) {
  if (!room?.outline.length) {
    return (
      <svg
        role="img"
        aria-label="구조가 아직 없는 프로젝트"
        viewBox="0 0 12 9"
        width={size ?? "100%"}
        height={size}
      >
        <rect
          x={1.5}
          y={1}
          width={9}
          height={7}
          rx={0.45}
          fill={roomFills[0]}
          stroke={detailColor}
          strokeWidth={0.09}
          strokeDasharray="0.35 0.25"
        />
      </svg>
    )
  }

  const { width, depth } = room.bounds
  const padding = Math.max(0.26, ...room.walls.map((wall) => wall.thickness))
  const viewWidth = width + padding * 2
  const viewDepth = depth + padding * 2
  const neighborhood = [...new Set(room.rooms.map(({ name }) => name))]
    .slice(0, 2)
    .join(", ")
  const count = room.rooms.length
  const description = neighborhood
    ? `${neighborhood}${count > 2 ? " 등" : ""} ${count}개 공간 도면`
    : "프로젝트 도면"
  const fontSize = (11 * Math.max(viewWidth, viewDepth)) / (size ?? 240)
  const openingsByWall = new Map<string, Opening[]>()
  for (const opening of room.openings) {
    const openings = openingsByWall.get(opening.wallId)
    if (openings) openings.push(opening)
    else openingsByWall.set(opening.wallId, [opening])
  }

  return (
    <svg
      role="img"
      aria-label={title ? `${title}, ${description}` : description}
      viewBox={`${-padding} ${-padding} ${viewWidth} ${viewDepth}`}
      width={size ?? "100%"}
      height={size}
    >
      <path
        d={`M ${room.outline.map((point) => point.join(",")).join(" L ")} Z`}
        fill={roomFills[0]}
      />
      {room.rooms.map(({ name, polygon }, index) => (
        <polygon
          key={`${name}-${index}`}
          points={polygon.map((point) => point.join(",")).join(" ")}
          fill={roomFills[index % roomFills.length]}
        />
      ))}
      {room.walls.map((wall) => (
        <WallDrawing
          key={wall.id}
          wall={wall}
          openings={openingsByWall.get(wall.id) ?? []}
          outline={room.outline}
        />
      ))}
      {furniture.map((item) => {
        const product = furnitureSize(item)
        const w = product?.width ?? 0.6
        const d = product?.depth ?? 0.6
        return (
          <rect
            key={item.id}
            x={item.x - w / 2}
            y={item.z - d / 2}
            width={w}
            height={d}
            rx={Math.min(w, d) * 0.15}
            transform={`rotate(${item.rotation} ${item.x} ${item.z})`}
            fill={item.color}
            stroke={wallColor}
            strokeWidth={0.025}
          />
        )
      })}
      {(size ?? 240) >= 180 &&
        room.rooms.map((label, index) => {
          const xs = label.polygon.map(([x]) => x)
          const zs = label.polygon.map(([, z]) => z)
          if (
            Math.max(...xs) - Math.min(...xs) <
              fontSize * (label.name.length + 0.5) ||
            Math.max(...zs) - Math.min(...zs) < fontSize * 1.4
          )
            return null
          const [x, z] = roomCenter(label)
          return (
            <text
              key={`${label.name}-${index}`}
              x={x}
              y={z}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={fontSize}
              fill={wallColor}
              stroke={roomFills[index % roomFills.length]}
              strokeWidth={fontSize * 0.2}
              paintOrder="stroke"
            >
              {label.name}
            </text>
          )
        })}
    </svg>
  )
}
