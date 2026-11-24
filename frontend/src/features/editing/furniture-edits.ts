import {
  constrainFurniturePose,
  findFreePlacement,
  isFreePlacement,
} from "../studio/furniture-motion"
import { roomCenter, roomForFurniture } from "../studio/house-navigation"
import { maxFurnitureCount } from "../studio/input-limits"
import { footprint, solidWalls, wallBox } from "../studio/placement-issues"
import type { Furniture, Point2, Project, RoomLabel } from "../studio/types"

export const alignActions = [
  { id: "left", label: "왼쪽 정렬" },
  { id: "right", label: "오른쪽 정렬" },
  { id: "top", label: "위쪽 정렬" },
  { id: "bottom", label: "아래쪽 정렬" },
  { id: "center", label: "가운데 정렬" },
  { id: "distribute", label: "같은 간격 배치" },
] as const

export type FurnitureEdit =
  | (typeof alignActions)[number]["id"]
  | "wall"
  | "roomCenter"
  | "lock"
  | "unlock"
  | "delete"
  | "rotate"
  | "rotateBack"

export type SelectionAction =
  | FurnitureEdit
  | "copy"
  | "paste"
  | "duplicate"
  | "group"
  | "ungroup"

const skin = 1e-5
const distance = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1])
const normalizedDegrees = (angle: number) => ((angle % 360) + 360) % 360

function furnitureRoom(project: Project, item: Furniture) {
  const rooms = project.room?.rooms ?? []
  return rooms[roomForFurniture(rooms, item)] ?? null
}

function boundsRoom(project: Project): RoomLabel {
  const { width, depth } = project.room?.bounds ?? project.dimensions
  return {
    name: "",
    polygon: project.room?.outline.length
      ? project.room.outline
      : [
          [0, 0],
          [width, 0],
          [width, depth],
          [0, depth],
        ],
  }
}

export function pasteFurniture(
  project: Project,
  source: Furniture[],
  newId: () => string,
  room?: RoomLabel | null,
  at?: Point2
) {
  if (
    !source.length ||
    source.length + project.furniture.length > maxFurnitureCount
  )
    return null
  const first = source[0]
  const [x, z] =
    at ?? (room ? roomCenter(room) : [first.x + 0.2, first.z + 0.2])
  const placed: Furniture[] = []
  for (const item of source) {
    const copy = {
      ...item,
      id: newId(),
      x: x + item.x - first.x,
      z: z + item.z - first.z,
    }
    delete copy.locked
    const inRoom =
      room ?? (at ? furnitureRoom(project, copy) : furnitureRoom(project, item))
    const candidate = findFreePlacement(
      { ...project, furniture: [...project.furniture, ...placed] },
      copy,
      inRoom
    )
    if (!candidate) return null
    placed.push(candidate)
  }
  return placed
}

function snapToWall(project: Project, item: Furniture, room: RoomLabel | null) {
  const box = footprint(item)
  if (!box) return null
  const outline = boundsRoom(project).polygon
  const walls = project.room?.walls.length
    ? solidWalls(project.room)
    : outline.map((a, index) =>
        wallBox({
          id: "",
          a,
          b: outline[(index + 1) % outline.length],
          thickness: 0,
        })
      )
  const spots = walls.flatMap((wall) => {
    if (wall.width < box.width) return []
    const dx = item.x - wall.center[0]
    const dz = item.z - wall.center[1]
    const along = Math.max(
      box.width - wall.width,
      Math.min(wall.width - box.width, dx * wall.x[0] + dz * wall.x[1])
    )
    const side = dx * wall.z[0] + dz * wall.z[1] < 0 ? -1 : 1
    const backX = -side * wall.z[0]
    const backZ = -side * wall.z[1]
    const offset = box.depth + wall.depth + skin
    const target = {
      ...item,
      x: wall.center[0] + wall.x[0] * along - backX * offset,
      z: wall.center[1] + wall.x[1] * along - backZ * offset,
      // The models' back is +Z at zero degrees.
      rotation: normalizedDegrees((Math.atan2(-backX, backZ) * 180) / Math.PI),
    }
    return [target]
  })
  spots.sort(
    (a, b) =>
      distance([a.x, a.z], box.center) - distance([b.x, b.z], box.center)
  )
  return spots.find((spot) => isFreePlacement(project, spot, room)) ?? null
}

function alignment(
  items: Furniture[],
  edit: (typeof alignActions)[number]["id"]
) {
  const boxes = items.map(footprint)
  if (boxes.some((box) => !box)) return null
  const spread = (key: "x" | "z") =>
    Math.max(...items.map((item) => item[key])) -
    Math.min(...items.map((item) => item[key]))
  const axis =
    edit === "top" ||
    edit === "bottom" ||
    (edit === "distribute" && spread("z") > spread("x"))
      ? "z"
      : "x"
  const index = axis === "x" ? 0 : 1
  const rows = items.flatMap((item, i) => {
    const box = boxes[i]
    return box
      ? [
          {
            item,
            size:
              Math.abs(box.x[index]) * box.width +
              Math.abs(box.z[index]) * box.depth,
          },
        ]
      : []
  })
  const start = Math.min(...rows.map(({ item, size }) => item[axis] - size))
  const end = Math.max(...rows.map(({ item, size }) => item[axis] + size))
  if (edit === "distribute") {
    rows.sort((a, b) => a.item[axis] - b.item[axis])
    const gap =
      (end - start - rows.reduce((sum, { size }) => sum + size * 2, 0)) /
      (rows.length - 1)
    if (gap < 0) return null
    let edge = start
    return rows.map(({ item, size }) => {
      const next = { ...item, [axis]: edge + size }
      edge += size * 2 + gap
      return next
    })
  }
  return rows.map(({ item, size }) => ({
    ...item,
    [axis]:
      edit === "left" || edit === "top"
        ? start + size
        : edit === "right" || edit === "bottom"
          ? end - size
          : (start + end) / 2,
  }))
}

function rotateGroup(project: Project, items: Furniture[], degrees: number) {
  const cx = items.reduce((sum, item) => sum + item.x, 0) / items.length
  const cz = items.reduce((sum, item) => sum + item.z, 0) / items.length
  const radius = Math.max(
    ...items.map((item) => Math.hypot(item.x - cx, item.z - cz))
  )
  const steps = Math.max(18, Math.ceil((radius * Math.PI) / 2 / 0.05))
  const rotateBy = (angle: number) => {
    const radians = (angle * Math.PI) / 180
    const cosine = Math.cos(radians)
    const sine = Math.sin(radians)
    return items.map((item) => ({
      ...item,
      x: cx + (item.x - cx) * cosine - (item.z - cz) * sine,
      z: cz + (item.x - cx) * sine + (item.z - cz) * cosine,
      rotation: normalizedDegrees(item.rotation + angle),
    }))
  }
  for (let step = 1; step <= steps; step++) {
    const poses = rotateBy((degrees * step) / steps)
    if (!validPoses(project, poses)) return null
  }
  return rotateBy(degrees)
}

function validPoses(project: Project, poses: Furniture[]) {
  const ids = new Set(poses.map(({ id }) => id))
  const scene = {
    ...project,
    furniture: [
      ...project.furniture.filter(({ id }) => !ids.has(id)),
      ...poses,
    ],
  }
  return poses.every((item) => isFreePlacement(scene, item))
}

export function translateSelection(
  project: Project,
  ids: string[],
  anchor: Furniture,
  x: number,
  z: number
) {
  const members = project.furniture.filter(
    (item) => !item.locked && ids.includes(item.id)
  )
  const shift: Point2 = [x - anchor.x, z - anchor.z]
  const distanceSquared = shift[0] ** 2 + shift[1] ** 2
  if (
    !members.length ||
    !Number.isFinite(distanceSquared) ||
    distanceSquared < skin ** 2
  )
    return null
  let fraction = 1
  for (const item of members) {
    const target = { x: item.x + shift[0], z: item.z + shift[1] }
    const pose = constrainFurniturePose(project, item, target, undefined, false)
    if (
      Math.abs(pose.x - target.x) < skin &&
      Math.abs(pose.z - target.z) < skin
    )
      continue
    let low = 0
    let high = fraction
    for (let step = 0; step < 16; step++) {
      const mid = (low + high) / 2
      const x = item.x + shift[0] * mid
      const z = item.z + shift[1] * mid
      const next = constrainFurniturePose(
        project,
        item,
        { x, z },
        undefined,
        false
      )
      if (Math.abs(next.x - x) < skin && Math.abs(next.z - z) < skin) low = mid
      else high = mid
    }
    fraction = low
  }
  if (fraction * Math.sqrt(distanceSquared) < skin) return null
  return project.furniture.map((item) =>
    members.includes(item)
      ? {
          ...item,
          x: item.x + shift[0] * fraction,
          z: item.z + shift[1] * fraction,
        }
      : item
  )
}

export function editFurniture(
  project: Project,
  ids: string[],
  edit: FurnitureEdit,
  focus?: RoomLabel | null
) {
  const items = project.furniture.filter((item) => ids.includes(item.id))
  if (edit === "lock" || edit === "unlock") {
    const locked = edit === "lock"
    const changed = items.filter((item) => Boolean(item.locked) !== locked)
    return changed.length
      ? project.furniture.map((item) =>
          changed.includes(item) ? { ...item, locked } : item
        )
      : null
  }
  const movable = items.filter((item) => !item.locked)
  if (!movable.length) return null
  if (edit === "delete")
    return project.furniture.filter((item) => !movable.includes(item))
  let next: Furniture[] | null
  if (edit === "wall" || edit === "roomCenter") {
    const [item] = movable
    const room = focus ?? furnitureRoom(project, item)
    const [x, z] = roomCenter(room ?? boundsRoom(project))
    const pose =
      edit === "wall"
        ? snapToWall(project, item, room)
        : findFreePlacement(project, { ...item, x, z }, room)
    next = pose ? [pose] : null
  } else if (edit === "rotate" || edit === "rotateBack") {
    next = rotateGroup(project, movable, edit === "rotate" ? 90 : -90)
  } else {
    next =
      movable.length >= (edit === "distribute" ? 3 : 2)
        ? alignment(movable, edit)
        : null
  }
  if (!next || !validPoses(project, next)) return null
  const poses = new Map(next.map((item) => [item.id, item]))
  return next.some((item) => {
    const before = movable.find(({ id }) => id === item.id)!
    return (
      item.x !== before.x ||
      item.z !== before.z ||
      item.rotation !== before.rotation
    )
  })
    ? project.furniture.map((item) => poses.get(item.id) ?? item)
    : null
}
