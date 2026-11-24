import { catalog, furnitureSize } from "./data"
import { floorEntries, floorProject, isMultiFloor } from "./floors"
import { roomArea, roomForFurniture } from "./house-navigation"
import { squareMetersPerPyeong } from "./room-builder"
import type { Furniture, Opening, Point2, Project, Wall } from "./types"

/** 벽 두께 안쪽에 있는 점을 방 경계 위로 봅니다. */
const edgeTolerance = 0.15

function toPyeong(squareMeters: number) {
  return squareMeters / squareMetersPerPyeong
}

function polygonArea(polygon: Point2[]) {
  return roomArea({ name: "", polygon })
}

function perimeter(polygon: Point2[]) {
  return polygon.reduce((sum, [x, z], index) => {
    const [nextX, nextZ] = polygon[(index + 1) % polygon.length]
    return sum + Math.hypot(nextX - x, nextZ - z)
  }, 0)
}

function distanceToSegment(
  [px, pz]: Point2,
  [ax, az]: Point2,
  [bx, bz]: Point2
) {
  const dx = bx - ax
  const dz = bz - az
  const lengthSquared = dx * dx + dz * dz
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSquared)
        )
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

function onBoundary(polygon: Point2[], point: Point2) {
  return polygon.some(
    (corner, index) =>
      distanceToSegment(point, corner, polygon[(index + 1) % polygon.length]) <=
      edgeTolerance
  )
}

/** 문이나 창의 가운데 점입니다. from과 to는 벽의 a 끝에서 잰 거리입니다. */
function openingCenter(wall: Wall, opening: Opening): Point2 {
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
  const ratio = length === 0 ? 0 : (opening.from + opening.to) / 2 / length
  return [
    wall.a[0] + (wall.b[0] - wall.a[0]) * ratio,
    wall.a[1] + (wall.b[1] - wall.a[1]) * ratio,
  ]
}

function furnitureRow(item: Furniture) {
  const entry = furnitureSize(item)
  return {
    id: item.id,
    catalogId: item.catalogId,
    name: item.name,
    category: item.category,
    width: entry?.width ?? null,
    depth: entry?.depth ?? null,
    rotation: item.rotation,
    x: item.x,
    z: item.z,
  }
}

function buildFloorSpecification(project: Project) {
  const model = project.room
  const rooms = model?.rooms ?? []
  const walls = new Map(model?.walls.map((wall) => [wall.id, wall]))

  const openings = (model?.openings ?? []).map((opening) => {
    const wall = walls.get(opening.wallId)
    const center = wall ? openingCenter(wall, opening) : null
    const roomIndexes = center
      ? rooms.flatMap((room, index) =>
          onBoundary(room.polygon, center) ? [index] : []
        )
      : []
    const exterior =
      center !== null &&
      model !== undefined &&
      onBoundary(model.outline, center)
    return {
      id: opening.id,
      type: opening.type,
      typeLabel: opening.type === "door" ? "문" : "창",
      wallId: opening.wallId,
      roomIndexes,
      rooms: roomIndexes.map((index) => rooms[index].name),
      side: exterior ? "외벽" : "내벽",
      width: opening.to - opening.from,
      bottom: opening.bottom,
      top: opening.top,
    }
  })

  const placement = project.furniture.map((item) => ({
    item,
    roomIndex: roomForFurniture(rooms, item),
  }))

  const roomRows = rooms.map((room, index) => {
    const area = roomArea(room)
    const touching = openings.filter((opening) =>
      opening.roomIndexes.includes(index)
    )
    return {
      index,
      name: room.name,
      area,
      areaPyeong: toPyeong(area),
      perimeter: perimeter(room.polygon),
      doors: touching.filter((opening) => opening.type === "door").length,
      windows: touching.filter((opening) => opening.type === "window").length,
      furniture: placement
        .filter((entry) => entry.roomIndex === index)
        .map((entry) => furnitureRow(entry.item)),
    }
  })

  const furnitureSchedule = [
    ...new Set(project.furniture.map((item) => item.catalogId)),
  ].map((catalogId) => {
    const items = project.furniture.filter(
      (item) => item.catalogId === catalogId
    )
    const entry = catalog.find((candidate) => candidate.id === catalogId)
    return {
      catalogId,
      name: entry?.name ?? items[0].name,
      category: entry?.category ?? items[0].category,
      width: entry?.width ?? null,
      depth: entry?.depth ?? null,
      count: items.length,
    }
  })

  const area = model ? polygonArea(model.outline) : null

  return {
    overview: {
      name: project.name,
      roomType: project.roomType,
      area,
      areaPyeong: area === null ? null : toPyeong(area),
      wallHeight: model?.wallHeight ?? project.dimensions.height,
      bounds: model
        ? { ...model.bounds }
        : { width: project.dimensions.width, depth: project.dimensions.depth },
      roomCount: rooms.length,
      doorCount: openings.filter((opening) => opening.type === "door").length,
      windowCount: openings.filter((opening) => opening.type === "window")
        .length,
      furnitureCount: project.furniture.length,
    },
    rooms: roomRows,
    outsideFurniture: placement
      .filter((entry) => entry.roomIndex < 0)
      .map((entry) => furnitureRow(entry.item)),
    openings,
    furnitureSchedule,
  }
}

export function buildSpecification(project: Project) {
  if (!isMultiFloor(project))
    return { ...buildFloorSpecification(project), floors: [] }
  const parts = floorEntries(project).map((entry) => ({
    entry,
    spec: buildFloorSpecification(floorProject(project, entry)),
  }))
  const prefixed = (floor: string, name: string) => `${floor} · ${name}`
  const sum = (pick: (spec: (typeof parts)[number]["spec"]) => number) =>
    parts.reduce((total, part) => total + pick(part.spec), 0)
  const measured = parts.flatMap((part) =>
    part.spec.overview.area === null ? [] : [part.spec.overview.area]
  )
  const area = measured.length
    ? measured.reduce((total, value) => total + value, 0)
    : null
  const rooms = parts
    .flatMap(({ entry, spec }) =>
      spec.rooms.map((room) => ({
        ...room,
        name: prefixed(entry.floor.name, room.name),
      }))
    )
    .map((room, index) => ({ ...room, index }))
  const schedule = new Map<
    string,
    (typeof parts)[number]["spec"]["furnitureSchedule"][number]
  >()
  for (const { spec } of parts)
    for (const row of spec.furnitureSchedule) {
      const existing = schedule.get(row.catalogId)
      schedule.set(
        row.catalogId,
        existing ? { ...existing, count: existing.count + row.count } : row
      )
    }
  const base = parts[0].spec.overview
  return {
    overview: {
      ...base,
      name: project.name,
      roomType: project.roomType,
      area,
      areaPyeong: area === null ? null : toPyeong(area),
      roomCount: rooms.length,
      doorCount: sum((spec) => spec.overview.doorCount),
      windowCount: sum((spec) => spec.overview.windowCount),
      furnitureCount: sum((spec) => spec.overview.furnitureCount),
    },
    rooms,
    outsideFurniture: parts.flatMap(({ entry, spec }) =>
      spec.outsideFurniture.map((row) => ({
        ...row,
        id: `${entry.floor.id}:${row.id}`,
      }))
    ),
    openings: parts.flatMap(({ entry, spec }) =>
      spec.openings.map((opening) => ({
        ...opening,
        id: `${entry.floor.id}:${opening.id}`,
        rooms: opening.rooms.map((room) => prefixed(entry.floor.name, room)),
      }))
    ),
    furnitureSchedule: [...schedule.values()],
    floors: parts.map(({ entry, spec }) => ({
      id: entry.floor.id,
      name: entry.floor.name,
      elevation: entry.floor.elevation,
      height: entry.floor.height,
      area: spec.overview.area,
      roomCount: spec.overview.roomCount,
      furnitureCount: spec.overview.furnitureCount,
    })),
  }
}

export type Specification = ReturnType<typeof buildSpecification>
