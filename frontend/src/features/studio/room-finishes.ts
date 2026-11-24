import type {
  FinishKind,
  RoomFinish,
  RoomLabel,
  RoomModel,
  Wall,
} from "./types"

const epsilon = 1e-3

export type FinishSnapshot = (RoomFinish | undefined)[]

/**
 * Sets one finish on one room, or on every room when `target` is null.
 * Returns the same model when nothing changes so callers can skip history.
 */
export function withRoomFinish(
  model: RoomModel,
  target: number | null,
  kind: FinishKind,
  id: string | null
) {
  let changed = false
  const rooms = model.rooms.map<RoomLabel>((room, index) => {
    if (target !== null && index !== target) return room
    if ((room.finish?.[kind] ?? null) === id) return room
    changed = true
    const { finish, ...rest } = room
    const next = { ...finish }
    if (id === null) delete next[kind]
    else next[kind] = id
    return next.floor || next.wall ? { ...rest, finish: next } : rest
  })
  return changed ? { ...model, rooms } : model
}

export function finishSnapshot(model: RoomModel) {
  return model.rooms.map((room) => room.finish)
}

const finishKinds = ["floor", "wall"] as const

export function sameFinishes(a: RoomModel, b: RoomModel) {
  return (
    a.rooms.length === b.rooms.length &&
    a.rooms.every((room, index) =>
      finishKinds.every(
        (kind) =>
          (room.finish?.[kind] ?? null) ===
          (b.rooms[index].finish?.[kind] ?? null)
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
    const changed = finishKinds.filter(
      (kind) =>
        (mine.rooms[index].finish?.[kind] ?? null) !==
        (base.rooms[index].finish?.[kind] ?? null)
    )
    const outline = JSON.stringify(base.rooms[index].polygon)
    if (
      changed.length &&
      (JSON.stringify(server.polygon) !== outline ||
        JSON.stringify(room.polygon) !== outline)
    )
      return null
    // On a draft the draft keeps its own finishes; only my changes are laid on.
    const finish = { ...(onto === latest ? server.finish : room.finish) }
    for (const kind of changed) {
      const value = mine.rooms[index].finish?.[kind]
      if (value) finish[kind] = value
      else delete finish[kind]
    }
    const { finish: _old, ...rest } = room
    rooms.push(Object.keys(finish).length ? { ...rest, finish } : rest)
  }
  return { ...onto, rooms }
}

export function restoreFinishes(model: RoomModel, snapshot: FinishSnapshot) {
  return {
    ...model,
    rooms: model.rooms.map((room, index) => {
      const { finish: _current, ...rest } = room
      const finish = snapshot[index]
      return finish ? { ...rest, finish } : rest
    }),
  }
}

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
