import { maxStoredProjectLength, parseStoredRoom } from "./project-validation"
import type { Point2, RoomModel } from "./types"

export function recentFinishProjectId() {
  try {
    const id = localStorage.getItem("kokoro-active-local-project-v1")
    return id && /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null
  } catch {
    return null
  }
}

function sameBoundary(a: Point2[], b: Point2[]) {
  if (a.length !== b.length) return false
  const start = b.findIndex(([x, z]) => x === a[0][0] && z === a[0][1])
  if (start < 0) return false
  return [1, -1].some((step) =>
    a.every(([x, z], i) => {
      const point = b[(start + i * step + b.length) % b.length]
      return x === point[0] && z === point[1]
    })
  )
}

export function importRecentFinishes(model: RoomModel) {
  const id = recentFinishProjectId()
  const raw = id && localStorage.getItem(`kokoro-project-v2:${id}`)
  if (!raw || raw.length > maxStoredProjectLength)
    throw new Error("최근 도면을 읽을 수 없어요.")
  const source = JSON.parse(raw)
  if (source?.id !== id || !source.room)
    throw new Error("최근 도면의 방 정보를 확인할 수 없어요.")
  if (
    source.floors !== undefined &&
    (!Array.isArray(source.floors) ||
      source.floors.length !== 1 ||
      (source.activeFloorId && source.activeFloorId !== source.floors[0]?.id))
  ) {
    throw new Error(
      "여러 층의 도면은 원래 작업공간에서 열어 주세요. 마감을 가져오지 않았어요."
    )
  }
  const original = parseStoredRoom(source.room)
  const mismatch = () =>
    new Error("두 도면의 방 이름과 모양이 일치할 때 가져올 수 있어요.")
  if (
    original.rooms.length !== model.rooms.length ||
    !sameBoundary(original.outline, model.outline)
  )
    throw mismatch()
  if (!original.rooms.some((r) => r.finish?.floor || r.finish?.wall))
    throw new Error("최근 도면에 선택한 마감재가 없어요.")
  const remaining = new Set(original.rooms)
  let changed = false
  const rooms = model.rooms.map((room) => {
    const matches = [...remaining].filter(
      (r) => r.name === room.name && sameBoundary(r.polygon, room.polygon)
    )
    if (matches.length !== 1) throw mismatch()
    const [match] = matches
    remaining.delete(match)
    if (
      room.finish &&
      room.finish.floor === match.finish?.floor &&
      room.finish.wall === match.finish?.wall &&
      room.floorFinish === match.floorFinish &&
      room.wallFinish === match.wallFinish
    )
      return room
    changed = true
    const { floorFinish: _floor, wallFinish: _wall, ...label } = room
    return {
      ...label,
      finish: match.finish ?? {},
      ...(match.floorFinish && { floorFinish: match.floorFinish }),
      ...(match.wallFinish && { wallFinish: match.wallFinish }),
    }
  })
  return changed ? { ...model, rooms } : model
}
