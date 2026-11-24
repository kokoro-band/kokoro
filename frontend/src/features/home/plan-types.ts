import {
  addOpening,
  buildRoomModel,
  exteriorThickness,
  round,
  squareMetersPerPyeong,
} from "@/features/studio/room-builder"
import type { RoomDraft, RoomRect } from "@/features/studio/room-builder"
import type { Point2, RoomModel, Wall } from "@/features/studio/types"
import { transformRoom } from "./plan-transform"
import type { PlanTransform, PlanType } from "./types"

function apartment(
  code: string,
  arrangement: "판상형" | "타워형",
  exclusiveSquareMeters: number,
  supplySquareMeters: number,
  roomCount: PlanType["roomCount"],
  bathroomCount: number
) {
  return {
    id: `apartment-${code.toLowerCase()}`,
    code,
    name: `아파트 ${code} ${arrangement}`,
    description:
      arrangement === "판상형"
        ? "거실과 침실이 같은 방향으로 나란히 놓인 평면이에요."
        : "거실과 침실이 서로 다른 방향으로 배치된 평면이에요.",
    propertyType: "아파트" as const,
    roomCount,
    bathroomCount,
    exclusiveSquareMeters,
    supplySquareMeters,
  }
}

export const planTypes: PlanType[] = [
  {
    id: "officetel-studio",
    code: "23",
    name: "원룸 오피스텔",
    description: "현관 쪽 주방을 지나면 창가에 생활 공간이 이어져요.",
    propertyType: "오피스텔",
    roomCount: "1개",
    bathroomCount: 1,
    exclusiveSquareMeters: 23,
    supplySquareMeters: 31,
  },
  {
    id: "villa-two-room",
    code: "46",
    name: "투룸 빌라",
    description: "거실을 중심으로 안방과 작은방을 오갈 수 있어요.",
    propertyType: "빌라 & 연립",
    roomCount: "2개",
    bathroomCount: 1,
    exclusiveSquareMeters: 46,
    supplySquareMeters: 61,
  },
  apartment("49A", "판상형", 49, 66, "2개", 1),
  apartment("59A", "판상형", 59, 80, "3개", 2),
  apartment("59B", "타워형", 59, 80, "3개", 2),
  apartment("74A", "판상형", 74, 100, "3개", 2),
  apartment("84A", "판상형", 84, 112, "3개", 2),
  apartment("84B", "타워형", 84, 113, "3개", 2),
  apartment("114A", "판상형", 114, 151, "4개", 2),
]

export function planTypeById(id: string) {
  return planTypes.find((type) => type.id === id)
}

export function formatArea(squareMeters: number) {
  return {
    pyeong: round(squareMeters / squareMetersPerPyeong, 1),
    squareMeters,
  }
}

function rect(
  id: string,
  name: string,
  x: number,
  z: number,
  right: number,
  bottom: number
) {
  return { id, name, x, z, width: round(right - x), depth: round(bottom - z) }
}

function studioLayout() {
  return {
    rooms: [
      rect("living", "거실", 0, 2, 4.6, 5),
      rect("bath", "욕실", 0, 0, 1.8, 2),
      rect("entry", "현관", 1.8, 0, 3.1, 2),
      rect("kitchen", "주방", 3.1, 0, 4.6, 2),
    ],
    connections: [
      ["entry", "living"],
      ["entry", "bath"],
      ["living", "kitchen"],
    ],
  }
}

function villaLayout() {
  return {
    rooms: [
      rect("living", "거실", 2.7, 2.5, 5.5, 6.2),
      rect("main", "안방", 0, 2.5, 2.7, 6.2),
      rect("bed2", "방2", 5.5, 2.5, 8, 5.2),
      rect("bath", "욕실", 0, 0, 1.8, 2.5),
      rect("kitchen", "주방", 1.8, 0, 5.5, 2.5),
      rect("entry", "현관", 5.5, 0, 8, 2.5),
    ],
    connections: [
      ["living", "main"],
      ["living", "bed2"],
      ["entry", "kitchen"],
      ["kitchen", "living"],
      ["kitchen", "bath"],
    ],
  }
}

function slabLayout(type: PlanType) {
  const wide = type.roomCount === "4개"
  const right = wide ? 13.2 : 10
  const hasThirdBedroom = type.roomCount !== "2개"
  return {
    rooms: [
      rect("living", "거실", 3.2, 3.9, 7, 7.5),
      rect("main", "안방", 0, 3.9, 3.2, 7.5),
      rect("bed2", "방2", 7, 3.9, 10, 7.5),
      rect("hall", "복도", 0, 2.6, right - 1.5, 3.9),
      rect("entry", "현관", right - 1.5, 2.6, right, 3.9),
      rect("bath", "욕실", 0, 0, 1.8, 2.6),
      rect("kitchen", "주방", 1.8, 0, 5.1, 2.6),
      rect(
        "service",
        type.bathroomCount > 1 ? "욕실2" : "다용도실",
        5.1,
        0,
        7.2,
        2.6
      ),
      rect("rear", hasThirdBedroom ? "방3" : "다용도방", 7.2, 0, 10, 2.6),
      ...(wide
        ? [
            rect("bed4", "방4", 10, 3.9, right, 7.5),
            rect("dressing", "드레스룸", 10, 0, right, 2.6),
          ]
        : []),
    ],
    connections: [
      ...[
        "living",
        "main",
        "bed2",
        "entry",
        "bath",
        "kitchen",
        "service",
        "rear",
      ].map((id) => ["hall", id]),
      ...(wide
        ? [
            ["hall", "bed4"],
            ["hall", "dressing"],
          ]
        : []),
    ],
  }
}

function towerLayout() {
  return {
    rooms: [
      rect("living", "거실", 3.4, 4.1, 7.7, 8.3),
      rect("main", "안방", 0, 4.1, 3.4, 7.5),
      rect("bed3", "방3", 7.7, 4.1, 10.2, 6.9),
      rect("hall", "복도", 0, 2.6, 8.6, 4.1),
      rect("entry", "현관", 8.6, 2.6, 10.2, 4.1),
      rect("service", "욕실2", 0, 0.8, 1.8, 2.6),
      rect("kitchen", "주방", 1.8, 0, 5.5, 2.6),
      rect("bath", "욕실", 5.5, 0, 7.3, 2.6),
      rect("bed2", "방2", 7.3, 0, 10.2, 2.6),
    ],
    connections: [
      ...["living", "main", "entry", "service", "kitchen", "bath", "bed2"].map(
        (id) => ["hall", id]
      ),
      ["living", "bed3"],
    ],
  }
}

function layoutFor(type: PlanType) {
  if (type.propertyType === "오피스텔") return studioLayout()
  if (type.propertyType === "빌라 & 연립") return villaLayout()
  return type.code.endsWith("B") ? towerLayout() : slabLayout(type)
}

function wallSpan(wall: Wall, room: RoomRect) {
  const [axis, fixed] = wall.a[0] === wall.b[0] ? [1, 0] : [0, 1]
  const min = [room.x, room.z]
  const max = [round(room.x + room.width), round(room.z + room.depth)]
  if (wall.a[fixed] !== min[fixed] && wall.a[fixed] !== max[fixed]) return null

  return [
    Math.max(Math.min(wall.a[axis], wall.b[axis]), min[axis]),
    Math.min(Math.max(wall.a[axis], wall.b[axis]), max[axis]),
  ]
}

function addRoomOpening(
  model: RoomModel,
  rooms: RoomRect[],
  type: "door" | "window",
  firstId: string,
  secondId?: string
) {
  const first = rooms.find(({ id }) => id === firstId)
  const second = rooms.find(({ id }) => id === secondId)
  if (!first || (secondId && !second)) return model

  const candidates = model.walls.flatMap((wall) => {
    if ((wall.thickness === exteriorThickness) === Boolean(second)) return []
    const firstSpan = wallSpan(wall, first)
    const secondSpan = second ? wallSpan(wall, second) : firstSpan
    if (!firstSpan || !secondSpan) return []
    const start = Math.max(firstSpan[0], secondSpan[0])
    const end = Math.min(firstSpan[1], secondSpan[1])
    const span = end - start
    if (span < 0.95) return []
    const axis = wall.a[0] === wall.b[0] ? 1 : 0
    const facesFront = axis === 0 && wall.a[1] === round(first.z + first.depth)
    const preference = Number(type === "window" && facesFront)
    return [
      {
        wall,
        span,
        center: Math.abs((start + end) / 2 - wall.a[axis]),
        preference,
      },
    ]
  })
  const best = candidates.sort(
    (a, b) => b.preference - a.preference || b.span - a.span
  )[0]
  return best
    ? addOpening(
        model,
        best.wall.id,
        type,
        best.center,
        Math.min(type === "door" ? 0.9 : 1.8, best.span - 0.12)
      )
    : model
}

export function planTypeRoom(planType: PlanType, transform: PlanTransform) {
  const { rooms: layout, connections } = layoutFor(planType)
  const baseArea = layout.reduce(
    (sum, room) => sum + room.width * room.depth,
    0
  )
  const scale = Math.sqrt(planType.exclusiveSquareMeters / baseArea)
  const meter = (value: number) => round(value * scale)

  const rooms = layout.map(({ id, name, x, z, width, depth }) =>
    rect(id, name, meter(x), meter(z), meter(x + width), meter(z + depth))
  )
  const balconies = rooms.filter(
    ({ id }) =>
      id === "living" || (id === "main" && planType.exclusiveSquareMeters >= 74)
  )
  for (const room of balconies) {
    const depth = 1.2
    if (transform.variant === "expanded") {
      room.depth = round(room.depth + depth)
    } else {
      rooms.push({
        ...room,
        id: `balcony-${room.id}`,
        name: "발코니",
        z: round(room.z + room.depth),
        depth,
      })
      connections.push([room.id, `balcony-${room.id}`])
    }
  }

  const draft: RoomDraft = {
    rooms,
    wallHeight: 2.4,
    source: {
      areaPyeong: formatArea(planType.exclusiveSquareMeters).pyeong,
      roomCount: rooms.length,
      preset: planType.id,
    },
  }
  let model = buildRoomModel(draft)
  model = addRoomOpening(model, rooms, "door", "entry")
  for (const [first, second] of connections) {
    model = addRoomOpening(model, rooms, "door", first, second)
  }
  for (const { id } of rooms) {
    if (["entry", "hall", "bath", "service"].includes(id)) continue
    if (
      transform.variant === "basic" &&
      rooms.some((room) => room.id === `balcony-${id}`)
    )
      continue
    model = addRoomOpening(model, rooms, "window", id)
  }

  // RoomDraft edges share a centimeter grid. Remove addition noise before
  model.rooms = model.rooms.map((room) => ({
    ...room,
    polygon: room.polygon.map(([x, z]): Point2 => [round(x), round(z)]),
  }))
  if (!transform.mirrorX && !transform.mirrorZ) return model

  const mirrored = transformRoom(model, transform)
  // The structure editor rebuilds draft walls with coordinate-based IDs.
  const wallIds = new Map<string, string>()
  const walls = mirrored.walls.map((wall) => {
    const id = `w-${[...wall.a, ...wall.b].map((coordinate) => round(coordinate)).join("-")}`
    wallIds.set(wall.id, id)
    return { ...wall, id }
  })
  return {
    ...mirrored,
    walls,
    openings: mirrored.openings.map((opening) => ({
      ...opening,
      wallId: wallIds.get(opening.wallId) ?? opening.wallId,
    })),
  }
}
