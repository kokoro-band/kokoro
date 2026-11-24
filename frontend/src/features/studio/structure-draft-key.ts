import { activeFloorId, floorList } from "./floors"
import type { Project } from "./types"

export function structureDraftKey(project: Project, epoch: number) {
  const floorId = activeFloorId(project)
  const room = project.room
    ? {
        ...project.room,
        rooms: project.room.rooms?.map(({ name, polygon }) => ({
          name,
          polygon,
        })),
      }
    : floorList(project).find((floor) => floor.id === floorId)?.height
  return `${project.id}:${floorId}:${epoch}:${JSON.stringify(room)}`
}
