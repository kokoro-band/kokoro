import source from "../../../../docs/contracts/room-finishes.json?raw"
import original from "../../../../docs/contracts/finish-catalog.json?raw"
import type { FinishItem, Point2, RoomLabel, RoomModel, Wall } from "./types"

type BaseSurface = "floorFinish" | "wallFinish"
export const finishSurfaces = [
  "floorFinish",
  "wallFinish",
  "ceilingFinish",
] as const
export type Surface = (typeof finishSurfaces)[number]
type Finish = {
  name: string
  color: string
  price: number
}
type Catalog = Record<Surface, Record<string, Finish>>
export const studioCatalog: Catalog = JSON.parse(source)
export const sourceCatalog: Record<Surface, Record<string, FinishItem>> = {
  floorFinish: {},
  wallFinish: {},
  ceilingFinish: {},
}
const sourceItems: FinishItem[] = JSON.parse(original).items
for (const item of sourceItems) {
  sourceCatalog[item.kind === "floor" ? "floorFinish" : "wallFinish"][item.id] =
    item
}
export const finishCatalog: Catalog = {
  ceilingFinish: studioCatalog.ceilingFinish,
  floorFinish: { ...studioCatalog.floorFinish, ...sourceCatalog.floorFinish },
  wallFinish: { ...studioCatalog.wallFinish, ...sourceCatalog.wallFinish },
}
export const defaultFinishes = {
  floorFinish: "oak",
  wallFinish: "linen",
  ceilingFinish: "original",
}
const kinds = { floorFinish: "floor", wallFinish: "wall" } as const

export function selectedFinish(room: RoomLabel, surface: Surface) {
  if (surface === "ceilingFinish")
    return room.ceilingFinish ?? defaultFinishes.ceilingFinish
  return (
    room[surface] ??
    (room.finish ? room.finish[kinds[surface]] : defaultFinishes[surface])
  )
}

export function finishId(room: RoomLabel, surface: Surface) {
  return selectedFinish(room, surface) ?? defaultFinishes[surface]
}

// Original plans only charged selected surfaces. Mark their other rooms when reading,
// so editing the first material does not change the cost of an untouched room.
export function restoreSourceDefaults(model: RoomModel): RoomModel {
  if (
    !Array.isArray(model.rooms) ||
    !model.rooms.some((room) => room.finish) ||
    model.rooms.some((room) => room.floorFinish || room.wallFinish) ||
    model.rooms.every((room) => room.finish)
  )
    return model
  return {
    ...model,
    rooms: model.rooms.map((room) =>
      room.finish ? room : { ...room, finish: {} }
    ),
  }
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
    if (index !== null && index !== i) return room
    if (selectedFinish(room, surface) === id) return room
    changed = true
    const next = { ...room }
    if (surface === "ceilingFinish") {
      if (id === defaultFinishes.ceilingFinish) delete next.ceilingFinish
      else next.ceilingFinish = id
      return next
    }
    const kind = kinds[surface]
    if (Object.hasOwn(sourceCatalog[surface], id)) {
      // Entering the source catalog otherwise turns an implicit native finish into an unselected surface.
      const otherSurface =
        surface === "floorFinish" ? "wallFinish" : "floorFinish"
      if (!room.finish && !room[otherSurface])
        next[otherSurface] = defaultFinishes[otherSurface]
      delete next[surface]
      next.finish = { ...room.finish, [kind]: id }
    } else {
      next[surface] = id
      if (room.finish) {
        next.finish = { ...room.finish }
        delete next.finish[kind]
      }
    }
    return next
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
  if (room.finish?.wall) {
    wallArea = room.polygon.reduce((sum, [x, z], i, polygon) => {
      const [nextX, nextZ] = polygon[(i + 1) % polygon.length]
      return sum + Math.hypot(nextX - x, nextZ - z) * model.wallHeight
    }, 0)
  }
  wallArea = Math.max(0, wallArea - openingArea)
  const floor = finishCatalog.floorFinish[finishId(room, "floorFinish")]
  const wall = finishCatalog.wallFinish[finishId(room, "wallFinish")]
  function cost(surface: BaseSurface, area: number, price: number) {
    if (room.finish && !room[surface]) {
      if (!room.finish[kinds[surface]]) return 0
      area = Math.round(area * 100) / 100
    }
    return Math.round(area * price)
  }
  const ceiling = finishCatalog.ceilingFinish[finishId(room, "ceilingFinish")]
  const ceilingCost = Math.round(floorArea * ceiling.price)
  const floorCost = cost("floorFinish", floorArea, floor.price)
  const wallCost = cost("wallFinish", wallArea, wall.price)
  return {
    floor,
    wall,
    floorArea,
    wallArea,
    openingArea,
    floorCost,
    wallCost,
    ceiling,
    ceilingCost,
    total: floorCost + wallCost + ceilingCost,
  }
}
