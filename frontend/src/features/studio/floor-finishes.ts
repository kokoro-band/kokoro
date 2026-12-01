import { activeFloorId, floorEntries } from "./floors"
import { finishSelection, type Surface } from "./room-finishes"
import type { Project, RoomFinishes, RoomLabel, RoomModel } from "./types"

export type FinishScope = "room" | "floor" | "house"
export type FloorFinishEdit = { roomFinishes: Map<string, RoomFinishes[]> }

function materials({
  floorFinish,
  wallFinish,
  ceilingFinish,
  finish,
}: RoomLabel): RoomFinishes {
  return {
    ...(floorFinish != null && { floorFinish }),
    ...(wallFinish != null && { wallFinish }),
    ...(ceilingFinish != null && { ceilingFinish }),
    ...(finish != null && { finish }),
  }
}

function editFloors(
  project: Project,
  edit: (floorId: string, model: RoomModel) => RoomModel
) {
  const updated = new Map<string, RoomModel>()
  const original: FloorFinishEdit = { roomFinishes: new Map() }
  for (const { floor, room } of floorEntries(project)) {
    if (!room?.rooms.length) continue
    const changed = edit(floor.id, room)
    if (changed === room) continue
    updated.set(floor.id, changed)
    original.roomFinishes.set(floor.id, room.rooms.map(materials))
  }
  if (!updated.size) return { project, original }
  const active = activeFloorId(project)
  return {
    project: {
      ...project,
      room: updated.get(active) ?? project.room,
      floors: project.floors?.map((floor) =>
        floor.id !== active && updated.has(floor.id)
          ? { ...floor, room: updated.get(floor.id) }
          : floor
      ),
    },
    original,
  }
}

export function applyFloorFinishes(
  project: Project,
  scope: FinishScope,
  index: number | null,
  surface: Surface,
  id: string
) {
  return editFloors(project, (floor, room) => {
    if (scope !== "house" && floor !== activeFloorId(project)) return room
    if (scope === "room" && index === null) return room
    return finishSelection(room, scope === "room" ? index : null, surface, id)
  })
}

export function restoreFloorFinishes(project: Project, edit: FloorFinishEdit) {
  const floors = floorEntries(project)
  if (
    [...edit.roomFinishes.keys()].some(
      (id) =>
        !floors.some(
          (entry) => entry.floor.id === id && entry.room?.rooms.length
        )
    )
  )
    throw new Error("층 구성이 달라져 이전 마감을 복원할 수 없어요.")
  return editFloors(project, (floor, room) => {
    const original = edit.roomFinishes.get(floor)
    if (!original) return room
    if (original.length !== room.rooms.length)
      throw new Error("방 구조가 달라져 이전 마감을 복원할 수 없어요.")
    return {
      ...room,
      rooms: room.rooms.map(
        (
          {
            floorFinish: _floor,
            wallFinish: _wall,
            ceilingFinish: _ceiling,
            finish: _finish,
            ...structure
          },
          i
        ) => ({ ...structure, ...original[i] })
      ),
    }
  })
}
