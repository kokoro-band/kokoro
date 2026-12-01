import { activeFloorId, floorEntries, switchFloor } from "./floors"
import { canDropFurniture, findFreePlacement } from "./furniture-motion"
import { roomCenter } from "./house-navigation"
import { maxFurnitureCount } from "./input-limits"
import type { Furniture, Project } from "./types"

type FloorFurnitureSlot = {
  floorId: string
  x: number
  z: number
  index: number
  originalObstacles?: string
}
export type FloorFurnitureMove = { id: string; slot: FloorFurnitureSlot }

export function roomMoveTargets(project: Project, selectedRoom: number) {
  const floors = floorEntries(project)
  return floors
    .flatMap(({ floor, room, active }) =>
      (room?.rooms ?? []).flatMap((entry, roomIndex) =>
        active && roomIndex === selectedRoom
          ? []
          : [
              {
                floorId: floor.id,
                roomIndex,
                name:
                  floors.length === 1
                    ? entry.name
                    : `${floor.name} ${entry.name}`,
              },
            ]
      )
    )
    .map((target, index) => ({ ...target, index }))
}

// Older plans can contain overlaps. The inverse move may restore that exact pose
// only while the collision geometry and the other furniture still match.
function obstacleKey(project: Project, item: Furniture) {
  const room = project.room
  const shape = (furniture: Furniture) => [
    furniture.catalogId,
    furniture.rotation,
    furniture.size?.width,
    furniture.size?.depth,
  ]
  return JSON.stringify([
    project.dimensions.width,
    project.dimensions.depth,
    room?.bounds.width,
    room?.bounds.depth,
    room?.outline,
    room?.walls.map((w) => [w.id, w.a, w.b, w.thickness]),
    room?.openings.map((o) => [
      o.id,
      o.wallId,
      o.type,
      o.from,
      o.to,
      o.bottom,
      o.top,
    ]),
    room?.rooms.map((label) => label.polygon),
    shape(item),
    project.furniture
      .filter((other) => other.id !== item.id)
      .map((other) => [other.id, other.x, other.z, ...shape(other)]),
  ])
}

export function transferFurniture(
  project: Project,
  id: string,
  target: { floorId: string; roomIndex: number } | FloorFurnitureSlot
) {
  const index = project.furniture.findIndex((item) => item.id === id)
  const item = project.furniture[index]
  if (!item || item.locked)
    throw new Error("잠금을 풀고 가구를 다시 선택해 주세요.")
  if (activeFloorId(project) === target.floorId)
    throw new Error("옮길 층을 다시 선택해 주세요.")
  const destination = switchFloor(
    {
      ...project,
      furniture: project.furniture.filter((source) => source.id !== id),
    },
    target.floorId
  )
  if (destination.furniture.some((other) => other.id === id))
    throw new Error("도착할 층에 같은 ID의 가구가 있어 옮길 수 없어요.")
  if (destination.furniture.length >= maxFurnitureCount)
    throw new Error(
      `한 층에는 가구를 최대 ${maxFurnitureCount}개까지 놓을 수 있어요.`
    )
  let placed
  if ("roomIndex" in target) {
    const room = destination.room?.rooms[target.roomIndex]
    if (!room) throw new Error("옮길 방을 다시 선택해 주세요.")
    const [x, z] = roomCenter(room)
    placed = findFreePlacement(destination, { ...item, x, z }, room)
    if (!placed)
      throw new Error(`${room.name}에는 이 가구를 놓을 자리가 없어요.`)
  } else {
    placed = { ...item, x: target.x, z: target.z }
    const allowed =
      target.originalObstacles === undefined
        ? canDropFurniture(destination, placed)
        : target.originalObstacles === obstacleKey(destination, placed)
    if (!allowed)
      throw new Error("원래 자리가 비어 있어야 가구를 되돌릴 수 있어요.")
  }
  const furniture = [...destination.furniture]
  furniture.splice(
    "index" in target ? target.index : furniture.length,
    0,
    placed
  )
  return {
    project: { ...destination, furniture },
    inverse: {
      id,
      slot: {
        floorId: activeFloorId(project),
        index,
        x: item.x,
        z: item.z,
        ...(!canDropFurniture(project, item) && {
          originalObstacles: obstacleKey(project, item),
        }),
      },
    },
  }
}
