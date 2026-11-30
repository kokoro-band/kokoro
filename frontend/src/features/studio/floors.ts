import type { Furniture, Project, ProjectFloor, RoomModel } from "./types"

/**
 * Floors stack independent plans by elevation. Stairs and openings between
 * floors are out of scope.
 *
 * Storage keeps the first floor in `room` and `furniture`, so a save made
 * before floors existed is a valid one-floor project. `floors[0]` then holds
 * only that floor's name and height. In the editor the selected floor's data
 * sits in `room` and `furniture` instead, marked by `activeFloorId`, so every
 * existing editing path works on the selected floor unchanged.
 */

export const baseFloorId = "floor-1"
export const maxFloorCount = 20
export const maxFloorNameLength = 40
export const minFloorHeight = 0.5
export const maxFloorHeight = 20

export type FloorEntry = {
  floor: ProjectFloor
  room?: RoomModel
  furniture: Furniture[]
  active: boolean
}

function round(value: number) {
  return Math.round(value * 1000) / 1000
}

function meta({
  room: _room,
  furniture: _furniture,
  ...metadata
}: ProjectFloor): ProjectFloor {
  return metadata
}

function withData(
  floor: ProjectFloor,
  room: RoomModel | undefined,
  furniture: Furniture[]
): ProjectFloor {
  return { ...meta(floor), ...(room ? { room } : {}), furniture }
}

type FloorSource = Pick<
  Project,
  "room" | "furniture" | "floors" | "activeFloorId"
> & { dimensions?: Project["dimensions"] }

export function floorList(project: FloorSource): ProjectFloor[] {
  if (project.floors?.length) return project.floors
  return [
    {
      id: baseFloorId,
      name: "1층",
      elevation: 0,
      height: project.room?.wallHeight ?? project.dimensions?.height ?? 2.4,
    },
  ]
}

export function activeFloorId(project: FloorSource) {
  return project.activeFloorId ?? floorList(project)[0].id
}

export function isUpperFloorActive(project: Project) {
  return activeFloorId(project) !== floorList(project)[0].id
}

export function floorEntries(project: FloorSource): FloorEntry[] {
  const active = activeFloorId(project)
  return floorList(project).map((floor) =>
    floor.id === active
      ? {
          floor: meta(floor),
          room: project.room,
          furniture: project.furniture,
          active: true,
        }
      : {
          floor: meta(floor),
          room: floor.room,
          furniture: floor.furniture ?? [],
          active: false,
        }
  )
}

export function totalFurnitureCount(project: FloorSource) {
  return floorEntries(project).reduce(
    (sum, floor) => sum + floor.furniture.length,
    0
  )
}

function fromEntries(
  project: Project,
  entries: FloorEntry[],
  active: string,
  restack = false
): Project {
  let elevation = 0
  const stacked = !restack
    ? entries
    : entries.map((entry) => {
        const height = entry.room?.wallHeight ?? entry.floor.height
        const floor = { ...entry.floor, elevation: round(elevation), height }
        elevation += height
        return { ...entry, floor }
      })
  const selected = stacked.find((entry) => entry.floor.id === active)!
  const { room: _room, ...rest } = project
  return {
    ...rest,
    ...(selected.room ? { room: selected.room } : {}),
    furniture: selected.furniture,
    floors: stacked.map((entry) =>
      entry.floor.id === active
        ? meta(entry.floor)
        : withData(entry.floor, entry.room, entry.furniture)
    ),
    activeFloorId: active,
  }
}

export function switchFloor(project: Project, floorId: string): Project {
  if (floorId === activeFloorId(project)) return project
  const entries = floorEntries(project)
  if (!entries.some((entry) => entry.floor.id === floorId))
    throw new Error("층을 찾을 수 없어요.")
  return fromEntries(project, entries, floorId)
}

export function canonicalProject(project: Project): Project {
  const { activeFloorId: _active, ...rest } = project
  if (!project.floors?.length) return rest
  const { activeFloorId: _selected, ...stored } = fromEntries(
    project,
    floorEntries(project),
    floorList(project)[0].id
  )
  return stored
}

export function projectOnFloor(project: Project, floorId?: string) {
  if (
    !floorId ||
    floorId === activeFloorId(project) ||
    !project.floors?.some((floor) => floor.id === floorId)
  )
    return project
  return switchFloor(project, floorId)
}

function outlineCopy(room: RoomModel): RoomModel {
  return {
    version: room.version,
    unit: room.unit,
    wallHeight: room.wallHeight,
    outline: room.outline,
    walls: room.walls,
    openings: [],
    rooms: room.rooms.map(({ name, polygon }) => ({ name, polygon })),
    bounds: room.bounds,
  }
}

function newFloorId(entries: FloorEntry[]) {
  for (;;) {
    const id = `floor-${crypto.randomUUID().slice(0, 8)}`
    if (!entries.some((entry) => entry.floor.id === id)) return id
  }
}

export function addFloor(
  project: Project,
  options: { copyOutline: boolean; name?: string; id?: string }
) {
  const entries = floorEntries(project)
  if (entries.length >= maxFloorCount)
    throw new Error(`층은 ${maxFloorCount}개까지 만들 수 있어요.`)
  const top = entries.at(-1)!
  const floorId = options.id || newFloorId(entries)
  const room = options.copyOutline && project.room
  const added: FloorEntry = {
    floor: {
      id: floorId,
      name: checkedName(options.name ?? `${entries.length + 1}층`),
      elevation: round(top.floor.elevation + top.floor.height),
      height: room ? room.wallHeight : top.floor.height,
    },
    ...(room ? { room: outlineCopy(room) } : {}),
    furniture: [],
    active: false,
  }
  return {
    project: fromEntries(project, [...entries, added], activeFloorId(project)),
    floorId,
  }
}

function checkedName(name: string) {
  const trimmed = name.trim()
  if (!trimmed || trimmed.length > maxFloorNameLength)
    throw new Error(
      `층 이름은 공백이 아닌 ${maxFloorNameLength}자 이내로 적어 주세요.`
    )
  return trimmed
}

function update(
  project: Project,
  id: string,
  change: (entry: FloorEntry) => FloorEntry,
  restack = false
) {
  const entries = floorEntries(project)
  if (!entries.some((entry) => entry.floor.id === id))
    throw new Error("층을 찾을 수 없어요.")
  return fromEntries(
    project,
    entries.map((entry) => (entry.floor.id === id ? change(entry) : entry)),
    activeFloorId(project),
    restack
  )
}

export function renameFloor(project: Project, id: string, name: string) {
  const checked = checkedName(name)
  return update(project, id, (entry) => ({
    ...entry,
    floor: { ...entry.floor, name: checked },
  }))
}

export function moveFloor(project: Project, id: string, delta: -1 | 1) {
  const entries = floorEntries(project)
  const index = entries.findIndex((entry) => entry.floor.id === id)
  if (index < 0) throw new Error("층을 찾을 수 없어요.")
  const target = index + delta
  if (target < 0 || target >= entries.length) return project
  const next = [...entries]
  ;[next[index], next[target]] = [next[target], next[index]]
  return fromEntries(project, next, activeFloorId(project), true)
}

export function setFloorHeight(project: Project, id: string, height: number) {
  if (
    !Number.isFinite(height) ||
    height < minFloorHeight ||
    height > maxFloorHeight
  )
    throw new Error(
      `층 높이는 ${minFloorHeight}~${maxFloorHeight} m 사이로 적어 주세요.`
    )
  const rounded = round(height)
  return update(
    project,
    id,
    (entry) => {
      const tallest = Math.max(
        0,
        ...(entry.room?.openings.map((opening) => opening.top) ?? [])
      )
      if (rounded < tallest)
        throw new Error(
          `문이나 창보다 낮게 할 수 없어요. ${Math.ceil(Math.round(tallest * 1e6) / 1000) / 1000} m 이상으로 적어 주세요.`
        )
      return {
        ...entry,
        floor: { ...entry.floor, height: rounded },
        ...(entry.room ? { room: { ...entry.room, wallHeight: rounded } } : {}),
      }
    },
    true
  )
}

export function deleteFloor(project: Project, id: string) {
  const entries = floorEntries(project)
  const index = entries.findIndex((entry) => entry.floor.id === id)
  if (index < 0) throw new Error("층을 찾을 수 없어요.")
  if (entries.length === 1) throw new Error("마지막 층은 지울 수 없어요.")
  if (entries[index].furniture.some((item) => item.locked))
    throw new Error("이 층의 가구 잠금을 먼저 풀어 주세요.")
  const current = activeFloorId(project)
  const active =
    current === id ? entries[index === 0 ? 1 : index - 1].floor.id : current
  return fromEntries(
    project,
    entries.filter((entry) => entry.floor.id !== id),
    active,
    true
  )
}
