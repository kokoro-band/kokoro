import source from "../../../../docs/contracts/room-finishes.json?raw"
import type { Point2, RoomFinishes, RoomLabel, RoomModel, Wall } from "./types"

export type Surface = keyof RoomFinishes
type Finish = { name: string; color: string; price: number }
export const finishCatalog = JSON.parse(source) as Record<
  Surface,
  Record<string, Finish>
>
export const defaultFinishes = { floorFinish: "oak", wallFinish: "linen" }

export function finishId(room: RoomLabel, surface: Surface) {
  return room[surface] ?? defaultFinishes[surface]
}

export function finishSelection(
  model: RoomModel,
  index: number | null,
  surface: Surface,
  id: string
) {
  if (!Object.hasOwn(finishCatalog[surface], id)) return model
  let changed = false
  const rooms = model.rooms.map((room, i) => {
    if ((index !== null && index !== i) || finishId(room, surface) === id)
      return room
    changed = true
    return { ...room, [surface]: id }
  })
  return changed ? { ...model, rooms } : model
}

function signedArea(points: Point2[]) {
  return (
    points.reduce((sum, [x, z], index) => {
      const [nx, nz] = points[(index + 1) % points.length]
      return sum + x * nz - nx * z
    }, 0) / 2
  )
}

export type WallFace = { wall: Wall; from: number; to: number; side: number }

// 도면에 그려진 벽과 방 테두리가 겹치는 구간만 그 방의 실내 면이다.
export function roomWallFaces(model: RoomModel, room: RoomLabel) {
  const faces: WallFace[] = []
  const points = room.polygon
  const winding = Math.sign(signedArea(points))
  for (const wall of model.walls) {
    const dx = wall.b[0] - wall.a[0]
    const dz = wall.b[1] - wall.a[1]
    const length = Math.hypot(dx, dz)
    if (!length) continue
    const ux = dx / length
    const uz = dz / length
    for (let i = 0; i < points.length; i++) {
      const [ax, az] = points[i]
      const [bx, bz] = points[(i + 1) % points.length]
      const x = ax - wall.a[0]
      const z = az - wall.a[1]
      if (
        Math.abs(x * uz - z * ux) > 1e-6 ||
        Math.abs((bx - wall.a[0]) * uz - (bz - wall.a[1]) * ux) > 1e-6
      )
        continue
      const start = x * ux + z * uz
      const end = (bx - wall.a[0]) * ux + (bz - wall.a[1]) * uz
      const from = Math.max(0, Math.min(start, end))
      const to = Math.min(length, Math.max(start, end))
      if (to - from > 1e-6)
        faces.push({ wall, from, to, side: winding * Math.sign(end - start) })
    }
  }
  return faces
}

export function roomQuote(model: RoomModel, room: RoomLabel) {
  const floorArea = Math.abs(signedArea(room.polygon))
  let wallArea = 0
  let openingArea = 0
  for (const { wall, from, to } of roomWallFaces(model, room)) {
    wallArea += (to - from) * model.wallHeight
    for (const opening of model.openings) {
      if (opening.wallId === wall.id)
        openingArea +=
          Math.max(0, Math.min(to, opening.to) - Math.max(from, opening.from)) *
          (opening.top - opening.bottom)
    }
  }
  wallArea = Math.max(0, wallArea - openingArea)
  const floor = finishCatalog.floorFinish[finishId(room, "floorFinish")]
  const wall = finishCatalog.wallFinish[finishId(room, "wallFinish")]
  const floorCost = Math.round(floorArea * floor.price)
  const wallCost = Math.round(wallArea * wall.price)
  return {
    floor,
    wall,
    floorArea,
    wallArea,
    openingArea,
    floorCost,
    wallCost,
    total: floorCost + wallCost,
  }
}
