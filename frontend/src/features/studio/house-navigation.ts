import { catalog } from "./data"
import { labelPoint } from "./room-builder"
import type { Furniture, Point2, Project, RoomLabel, RoomModel } from "./types"

export function containsPoint(polygon: Point2[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i]
    const [xj, zj] = polygon[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi)
      inside = !inside
  }
  return inside
}

export function roomAtPoint(rooms: RoomLabel[], x: number, z: number) {
  return rooms.findIndex((room) => containsPoint(room.polygon, x, z))
}

export function roomForFurniture(rooms: RoomLabel[], item: Furniture) {
  return roomAtPoint(rooms, item.x, item.z)
}

export function roomCenter(room: RoomLabel): Point2 {
  return labelPoint(room.polygon)
}

export function roomArea(room: RoomLabel) {
  const twiceArea = room.polygon.reduce((sum, [x, z], index) => {
    const [nextX, nextZ] = room.polygon[(index + 1) % room.polygon.length]
    return sum + x * nextZ - nextX * z
  }, 0)
  return Math.abs(twiceArea) / 2
}

export function furniturePrice(item: Furniture) {
  return catalog.find((entry) => entry.id === item.catalogId)?.price ?? 0
}

export function projectTotal(project: Pick<Project, "furniture">) {
  return project.furniture.reduce((sum, item) => sum + furniturePrice(item), 0)
}

/** Shared geometry for the room selector and project library thumbnails. */
export function roomOutlineDrawing(model: RoomModel) {
  return {
    viewBox: `-0.3 -0.3 ${model.bounds.width + 0.6} ${model.bounds.depth + 0.6}`,
    outline: `M ${model.outline.join(" L ")} Z`,
    walls: model.walls
      .map(({ a, b }) => `M${a.join(",")}L${b.join(",")}`)
      .join(" "),
  }
}
