import { snapToWall } from "../catalog/wall-snap"
import { catalog, floorCoveringOf } from "./data"
import {
  doorClearances,
  footprint,
  insideRoom,
  overlaps,
  solidWalls,
  wallBox,
  type Box,
} from "./placement-issues"
import type { Furniture, Point2, Project, RoomLabel } from "./types"
import { roomAtPoint, roomForFurniture } from "./house-navigation"
import { maxFurnitureCount } from "./input-limits"

const EPSILON = 1e-8
const SKIN = 1e-6
const SNAP_DISTANCE = 0.1
const dot = (a: Point2, b: Point2) => a[0] * b[0] + a[1] * b[1]
const subtract = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]]
function neighbourFootprint(item: Furniture, other: Furniture) {
  if (
    item.id === other.id ||
    Boolean(floorCoveringOf(item)) !== Boolean(floorCoveringOf(other))
  )
    return null
  return footprint(other)
}

const radius = (box: Box, axis: Point2) =>
  box.floorCovering === "round"
    ? box.width
    : Math.abs(dot(box.x, axis)) * box.width +
      Math.abs(dot(box.z, axis)) * box.depth

/** `clearOf` also keeps the item off other furniture and door clearances. */
function constraints(
  project: Project,
  focus?: RoomLabel | null,
  clearOf?: Furniture,
  manual = false
) {
  const bounds = project.room?.bounds ?? project.dimensions
  const outline: Point2[] = project.room?.outline.length
    ? project.room.outline
    : [
        [0, 0],
        [bounds.width, 0],
        [bounds.width, bounds.depth],
        [0, bounds.depth],
      ]
  const polygons = focus ? [outline, focus.polygon] : [outline]
  // Manual edits cross internal walls; insertion still avoids every wall.
  const walls = solidWalls(project.room).filter(
    (wall) =>
      !manual ||
      outline.some((a, index) => {
        const edge = subtract(outline[(index + 1) % outline.length], a)
        const offset = subtract(wall.center, a)
        const length = Math.hypot(...edge)
        return (
          length > EPSILON &&
          Math.abs(edge[0] * offset[1] - edge[1] * offset[0]) <
            EPSILON * length &&
          Math.abs(edge[0] * wall.x[1] - edge[1] * wall.x[0]) <
            EPSILON * length &&
          dot(offset, edge) >= 0 &&
          dot(offset, edge) <= length * length
        )
      })
  )
  // Zero-thickness polygon edges still take part in the sweep, including
  // concave notches and room labels that do not have a physical wall.
  const obstacles = [
    ...walls,
    ...polygons.flatMap((polygon) =>
      polygon.map((a, index) =>
        wallBox({
          id: "boundary",
          a,
          b: polygon[(index + 1) % polygon.length],
          thickness: 0,
        })
      )
    ),
  ]
  const blockers = clearOf
    ? [
        ...doorClearances(project),
        ...project.furniture.flatMap((other) => {
          const box = neighbourFootprint(clearOf, other)
          return box ? [box] : []
        }),
      ]
    : []
  return {
    bounds,
    obstacles,
    blockers,
    valid(item: Furniture) {
      const box = footprint(item)
      return (
        !!box &&
        polygons.every((polygon) => insideRoom(polygon, box)) &&
        !walls.some((wall) => overlaps(box, wall)) &&
        !blockers.some((blocker) => overlaps(box, blocker))
      )
    },
  }
}

/** Earliest contact during the entire translation, not just its endpoint. */
function sweep(box: Box, obstacle: Box, delta: Point2) {
  const offset = subtract(box.center, obstacle.center)
  let enter = -Infinity
  let exit = Infinity
  let normal: Point2 = [0, 0]
  for (const axis of [box.x, box.z, obstacle.x, obstacle.z]) {
    const distance = dot(offset, axis)
    const speed = dot(delta, axis)
    const extent = radius(box, axis) + radius(obstacle, axis)
    if (Math.abs(speed) < EPSILON) {
      // Touching and moving parallel does not collide.
      if (Math.abs(distance) >= extent - EPSILON) return null
      continue
    }
    const a = (-extent - distance) / speed
    const b = (extent - distance) / speed
    const first = Math.min(a, b)
    if (first > enter) {
      enter = first
      normal = speed > 0 ? [-axis[0], -axis[1]] : axis
    }
    exit = Math.min(exit, Math.max(a, b))
    if (enter > exit) return null
  }
  if (
    exit <= EPSILON ||
    enter < -EPSILON ||
    enter > 1 ||
    enter >= exit - EPSILON
  )
    return null
  return { time: Math.max(0, enter), normal }
}

function slide(item: Furniture, target: Point2, obstacles: Box[]): Furniture {
  let next = { ...item }
  let delta = subtract(target, [item.x, item.z])
  for (
    let attempt = 0;
    attempt < 4 && Math.hypot(...delta) > EPSILON;
    attempt++
  ) {
    const box = footprint(next)
    if (!box) break
    let hit: ReturnType<typeof sweep> = null
    for (const obstacle of obstacles) {
      const contact = sweep(box, obstacle, delta)
      if (contact && (!hit || contact.time < hit.time)) hit = contact
    }
    if (!hit) return { ...next, x: next.x + delta[0], z: next.z + delta[1] }
    const time = Math.max(0, hit.time - SKIN / Math.hypot(...delta))
    next = { ...next, x: next.x + delta[0] * time, z: next.z + delta[1] * time }
    const remaining: Point2 = [delta[0] * (1 - time), delta[1] * (1 - time)]
    const intoWall = Math.min(0, dot(remaining, hit.normal))
    delta = [
      remaining[0] - intoWall * hit.normal[0],
      remaining[1] - intoWall * hit.normal[1],
    ]
  }
  return next
}

function snap(
  item: Furniture,
  delta: Point2,
  scene: ReturnType<typeof constraints>
) {
  let next = item
  // Two passes allow both faces of an inside corner to snap.
  for (let pass = 0; pass < 2; pass++) {
    const box = footprint(next)
    if (!box) return next
    let best = SNAP_DISTANCE + EPSILON
    let candidate: Furniture | null = null
    for (const wall of scene.obstacles) {
      const offset = subtract(box.center, wall.center)
      if (Math.abs(dot(offset, wall.x)) > wall.width + radius(box, wall.x))
        continue
      const signed = dot(offset, wall.z)
      const normal: Point2 = signed < 0 ? [-wall.z[0], -wall.z[1]] : wall.z
      if (dot(delta, normal) >= -EPSILON) continue
      const gap = Math.abs(signed) - radius(box, wall.z) - wall.depth
      if (gap <= SKIN * 2 || gap > best) continue
      const aligned = {
        ...next,
        x: next.x - normal[0] * gap,
        z: next.z - normal[1] * gap,
      }
      if (scene.valid(aligned)) {
        best = gap
        candidate = aligned
      }
    }
    if (!candidate) break
    // A snap must not jump over another wall at a corner.
    next = slide(next, [candidate.x, candidate.z], scene.obstacles)
  }
  return next
}

/**
 * Other furniture as magnet faces. Each item appears twice so that both pairs
 * of its sides attract, the way the two faces of a wall do.
 */
function furnitureFaces(project: Project, item: Furniture): Box[] {
  return project.furniture.flatMap((other) => {
    const box = neighbourFootprint(item, other)
    return box
      ? [
          box,
          { ...box, x: box.z, z: box.x, width: box.depth, depth: box.width },
        ]
      : []
  })
}

/**
 * Why a turn on the spot has no room: the wall it would sweep into, or the
 * furniture its turned footprint would newly cover. Furniture it already
 * overlaps is an existing draft problem, not a reason to refuse.
 */
export function turnBlocker(
  project: Project,
  current: Furniture,
  rotation: number
): "wall" | Furniture | null {
  const turned = constrainFurniturePose(
    project,
    current,
    { rotation },
    undefined,
    false
  )
  if (
    turned.x !== current.x ||
    turned.z !== current.z ||
    Math.abs(((turned.rotation - rotation + 540) % 360) - 180) > 1e-6
  )
    return "wall"
  const before = footprint(current)
  const after = footprint(turned)
  if (!before || !after) return null
  return (
    project.furniture.find((other) => {
      const box = neighbourFootprint(current, other)
      return box && overlaps(after, box) && !overlaps(before, box)
    }) ?? null
  )
}

/** A shallow magnet on walls and furniture releases once the footprint pushes past 10 cm. */
function magnetize(
  current: Furniture,
  target: Furniture,
  walls: Box[],
  scene: ReturnType<typeof constraints>
) {
  const before = footprint(current)
  const box = footprint(target)
  if (!before || !box) return target
  const delta = subtract(box.center, before.center)
  let best = SNAP_DISTANCE + EPSILON
  let next = target
  for (const wall of walls) {
    const distance = dot(subtract(before.center, wall.center), wall.z)
    if (Math.abs(distance) < radius(before, wall.z) + wall.depth - EPSILON)
      continue
    const normal: Point2 = distance < 0 ? [-wall.z[0], -wall.z[1]] : wall.z
    if (dot(delta, normal) >= -EPSILON) continue
    const offset = subtract(box.center, wall.center)
    if (
      Math.abs(dot(offset, wall.x)) >=
      wall.width + radius(box, wall.x) - EPSILON
    )
      continue
    const gap = dot(offset, normal) - radius(box, wall.z) - wall.depth
    if (Math.abs(gap) > best) continue
    const aligned = {
      ...target,
      x: target.x - normal[0] * gap,
      z: target.z - normal[1] * gap,
    }
    if (scene.valid(aligned)) {
      best = Math.abs(gap)
      next = aligned
    }
  }
  return next
}

/** Find a wall-safe position for newly added or previously invalid furniture. */
export function findFurniturePlacement(
  project: Project,
  item: Furniture,
  focus?: RoomLabel | null
): Furniture | null {
  return searchPlacement(constraints(project, focus), item)
}

/**
 * Nearest position that is wall-safe and also clear of other furniture and
 * door clearances. Every new placement (catalog and assistant) uses this.
 */
export function findFreePlacement(
  project: Project,
  item: Furniture,
  focus?: RoomLabel | null
): Furniture | null {
  const scene = constraints(project, focus, item)
  if (
    catalog.find((entry) => entry.id === item.catalogId)?.placement === "wall"
  )
    return snapToWall(project, item, focus, (spot) => scene.valid(spot))
  return searchPlacement(scene, item)
}

export function isFreePlacement(
  project: Project,
  item: Furniture,
  focus?: RoomLabel | null
) {
  return constraints(project, focus, item).valid(item)
}

export function canDropFurniture(
  project: Project,
  item: Furniture,
  focus?: RoomLabel | null
) {
  const rooms = project.room?.rooms ?? []
  const target = focus ?? rooms[roomAtPoint(rooms, item.x, item.z)]
  if (rooms.length > 0 && !target) return false
  return constraints(project, target, item).valid(item)
}

const arrayDirections = {
  right: [1, 0],
  left: [-1, 0],
  down: [0, 1],
  up: [0, -1],
} satisfies Record<string, Point2>

export type FurnitureArray = {
  direction: keyof typeof arrayDirections
  count: number
  gapCm: number
}

/** Builds all copies at their exact offsets before a caller can change the layout. */
export function arrayFurniture(
  project: Project,
  source: Furniture,
  { direction, count, gapCm }: FurnitureArray
): Furniture[] | string {
  if (!Number.isInteger(count) || count < 1)
    return "추가할 개수를 1 이상의 정수로 입력해 주세요."
  if (count + project.furniture.length > maxFurnitureCount)
    return `가구는 최대 ${maxFurnitureCount}개까지 배치할 수 있어요.`
  if (!Number.isFinite(gapCm) || gapCm < 0)
    return "가구 사이 여백을 0 이상의 숫자로 입력해 주세요."
  const rooms = project.room?.rooms ?? []
  const room = rooms[roomForFurniture(rooms, source)]
  const box = footprint(source)
  const scene = constraints(project, room, source)
  if (!box || (rooms.length > 0 && !room) || !scene.valid(source))
    return "원본 가구를 방 안의 빈자리로 옮긴 뒤 다시 시도해 주세요."

  const axis = arrayDirections[direction]
  const step = 2 * radius(box, axis) + gapCm / 100
  const copies: Furniture[] = []
  for (let index = 1; index <= count; index++) {
    const copy = {
      ...structuredClone(source),
      id: crypto.randomUUID(),
      x: source.x + axis[0] * step * index,
      z: source.z + axis[1] * step * index,
    }
    // Each consecutive pair is separated along this axis by its projected width plus the gap.
    if (!scene.valid(copy))
      return "이 방에 모두 놓을 수 없어요. 방향이나 개수 또는 여백을 바꿔 주세요."
    copies.push(copy)
  }
  return copies
}

function searchPlacement(
  scene: ReturnType<typeof constraints>,
  item: Furniture
): Furniture | null {
  if (scene.valid(item)) return item
  const box = footprint(item)
  if (
    !box ||
    radius(box, [1, 0]) * 2 > scene.bounds.width ||
    radius(box, [0, 1]) * 2 > scene.bounds.depth
  )
    return null
  const candidates: Furniture[] = []
  const projectFaces = (obstacle: Box, axes: Point2[]) => {
    for (const axis of axes) {
      for (const sign of [-1, 1]) {
        const distance = dot(subtract(box.center, obstacle.center), axis)
        const shift =
          sign * (radius(box, axis) + radius(obstacle, axis) + SKIN) - distance
        candidates.push({
          ...item,
          x: item.x + axis[0] * shift,
          z: item.z + axis[1] * shift,
        })
      }
    }
  }
  for (const wall of scene.obstacles) projectFaces(wall, [wall.z])
  // Furniture and door clearances can separate along either box's axes.
  for (const blocker of scene.blockers)
    projectFaces(blocker, [box.x, box.z, blocker.x, blocker.z])
  candidates.sort(
    (a, b) =>
      Math.hypot(a.x - item.x, a.z - item.z) -
      Math.hypot(b.x - item.x, b.z - item.z)
  )
  const projected = candidates.find((candidate) => scene.valid(candidate))
  if (projected) return projected
  // Search only on insertion/recovery, never on each valid drag frame.
  const x = Math.max(0, Math.min(scene.bounds.width, item.x))
  const z = Math.max(0, Math.min(scene.bounds.depth, item.z))
  const count = Math.ceil(
    Math.max(scene.bounds.width, scene.bounds.depth) / 0.1
  )
  for (let ring = 0; ring <= count; ring++) {
    for (let step = -ring; step <= ring; step++) {
      const points: Point2[] = [
        [step, -ring],
        [step, ring],
        [-ring, step],
        [ring, step],
      ]
      for (const [dx, dz] of points) {
        const candidate = { ...item, x: x + dx * 0.1, z: z + dz * 0.1 }
        if (scene.valid(candidate)) return candidate
      }
    }
  }
  return null
}

/** All manual editing paths use this before previewing or saving a pose. */
export function constrainFurniturePose(
  project: Project,
  current: Furniture,
  update: Partial<Pick<Furniture, "x" | "z" | "rotation">>,
  focus?: RoomLabel | null,
  magnetic = true
): Furniture {
  if (current.locked) return current
  const target = { ...current, ...update }
  if (![target.x, target.z, target.rotation].every(Number.isFinite))
    return current
  const scene = constraints(project, focus, undefined, true)
  if (!scene.valid(current)) {
    return findFurniturePlacement(project, target, focus) ?? current
  }
  let next = current
  const angle = ((target.rotation - current.rotation + 540) % 360) - 180
  // Inspect the turn as well as its final footprint (a 180-degree turn may
  // have a valid endpoint but sweep the long side of a sofa through a wall).
  const steps = Math.ceil(Math.abs(angle) / 0.5)
  for (let step = 1; step <= steps; step++) {
    const rotated = {
      ...current,
      rotation: (current.rotation + (angle * step) / steps + 360) % 360,
    }
    if (!scene.valid(rotated)) break
    next = rotated
  }
  next = slide(next, [target.x, target.z], scene.obstacles)
  if (magnetic) {
    next = magnetize(
      current,
      next,
      [...solidWalls(project.room), ...furnitureFaces(project, current)],
      scene
    )
    next = snap(
      next,
      subtract([target.x, target.z], [current.x, current.z]),
      scene
    )
  }
  return scene.valid(next) ? next : current
}
