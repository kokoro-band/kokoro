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

const surfaces = ["floorFinish", "wallFinish"] as const

export type FinishSnapshot = (RoomFinishes | undefined)[]

function finishesOf(room: RoomLabel) {
  const finishes: RoomFinishes = {}
  for (const surface of surfaces)
    if (room[surface]) finishes[surface] = room[surface]
  return Object.keys(finishes).length ? finishes : undefined
}

function withFinishes(room: RoomLabel, finishes: RoomFinishes | undefined) {
  const { floorFinish: _floor, wallFinish: _wall, ...rest } = room
  return { ...rest, ...finishes }
}

/**
 * Sets one finish on one room, or on every room when `target` is null.
 * Returns the same model when nothing changes so callers can skip history.
 */
export function withRoomFinish(
  model: RoomModel,
  target: number | null,
  surface: Surface,
  id: string | null
) {
  let changed = false
  const rooms = model.rooms.map((room, index) => {
    if (target !== null && index !== target) return room
    if ((room[surface] ?? null) === id) return room
    changed = true
    const finishes = { ...finishesOf(room) }
    if (id === null) delete finishes[surface]
    else finishes[surface] = id
    return withFinishes(room, finishes)
  })
  return changed ? { ...model, rooms } : model
}

export function finishSnapshot(model: RoomModel): FinishSnapshot {
  return model.rooms.map(finishesOf)
}

export function sameFinishes(a: RoomModel, b: RoomModel) {
  return (
    a.rooms.length === b.rooms.length &&
    a.rooms.every((room, index) =>
      surfaces.every(
        (surface) =>
          (room[surface] ?? null) === (b.rooms[index][surface] ?? null)
      )
    )
  )
}

/**
 * Lays the finish fields `mine` changed from `base` on the rooms of `onto`,
 * starting from `latest`'s finishes (or the draft's own when `onto` is a
 * draft). Null when a changed room cannot be matched by order and outline.
 */
export function mergeFinishes(
  base: RoomModel,
  mine: RoomModel,
  latest: RoomModel,
  onto: RoomModel = latest
) {
  const count = mine.rooms.length
  if (
    base.rooms.length !== count ||
    latest.rooms.length !== count ||
    onto.rooms.length !== count
  )
    return null
  const rooms: RoomLabel[] = []
  for (const [index, room] of onto.rooms.entries()) {
    const server = latest.rooms[index]
    const changed = surfaces.filter(
      (surface) =>
        (mine.rooms[index][surface] ?? null) !==
        (base.rooms[index][surface] ?? null)
    )
    const outline = JSON.stringify(base.rooms[index].polygon)
    if (
      changed.length &&
      (JSON.stringify(server.polygon) !== outline ||
        JSON.stringify(room.polygon) !== outline)
    )
      return null
    // On a draft the draft keeps its own finishes; only my changes are laid on.
    const finishes = { ...finishesOf(onto === latest ? server : room) }
    for (const surface of changed) {
      const value = mine.rooms[index][surface]
      if (value) finishes[surface] = value
      else delete finishes[surface]
    }
    rooms.push(withFinishes(room, finishes))
  }
  return { ...onto, rooms }
}

export function restoreFinishes(model: RoomModel, snapshot: FinishSnapshot) {
  return {
    ...model,
    rooms: model.rooms.map((room, index) =>
      withFinishes(room, snapshot[index])
    ),
  }
}

const epsilon = 1e-3

export type WallSpan = {
  roomIndex: number
  /** +1 is the left-hand normal of a→b, (-dz, dx); −1 is the other face. */
  side: 1 | -1
  from: number
  to: number
}

/**
 * Where room outlines run along a wall's center line. Room polygons from the
 * editor share their edges with wall center lines, so a collinear edge tells
 * which room each face of the wall belongs to and over which length.
 */
export function wallSpans(model: RoomModel, wall: Wall, roomIndex?: number) {
  const [ax, az] = wall.a
  const dx = wall.b[0] - ax
  const dz = wall.b[1] - az
  const length = Math.hypot(dx, dz)
  const spans: WallSpan[] = []
  if (length === 0) return spans
  const ux = dx / length
  const uz = dz / length
  const offLine = ([x, z]: [number, number]) =>
    Math.abs((x - ax) * uz - (z - az) * ux) > epsilon
  const along = ([x, z]: [number, number]) => (x - ax) * ux + (z - az) * uz
  const first = roomIndex ?? 0
  const end = roomIndex === undefined ? model.rooms.length : roomIndex + 1
  for (let labelIndex = first; labelIndex < end; labelIndex++) {
    const room = model.rooms[labelIndex]
    if (!room) continue
    const winding = room.polygon.reduce((sum, [x, z], index) => {
      const [nextX, nextZ] = room.polygon[(index + 1) % room.polygon.length]
      return sum + x * nextZ - nextX * z
    }, 0)
    room.polygon.forEach((p, index) => {
      const q = room.polygon[(index + 1) % room.polygon.length]
      if (offLine(p) || offLine(q)) return
      const from = Math.max(0, Math.min(along(p), along(q)))
      const to = Math.min(length, Math.max(along(p), along(q)))
      if (to - from <= epsilon) return
      const side = winding * (along(q) - along(p)) > 0 ? 1 : -1
      spans.push({ roomIndex: labelIndex, side, from, to })
    })
  }
  return spans
}

function perimeter(points: [number, number][]) {
  return points.reduce((sum, [x, z], index) => {
    const [nextX, nextZ] = points[(index + 1) % points.length]
    return sum + Math.hypot(nextX - x, nextZ - z)
  }, 0)
}

export function roomWallArea(model: RoomModel, roomIndex: number) {
  const room = model.rooms[roomIndex]
  if (!room) return 0
  const height = model.wallHeight
  let openings = 0
  for (const wall of model.walls) {
    const spans = wallSpans(model, wall, roomIndex)
    if (!spans.length) continue
    for (const opening of model.openings) {
      if (opening.wallId !== wall.id) continue
      const openingHeight =
        Math.min(opening.top, height) - Math.max(opening.bottom, 0)
      if (openingHeight <= 0) continue
      for (const span of spans) {
        const width =
          Math.min(opening.to, span.to) - Math.max(opening.from, span.from)
        if (width > 0) openings += width * openingHeight
      }
    }
  }
  return Math.max(0, perimeter(room.polygon) * height - openings)
}
