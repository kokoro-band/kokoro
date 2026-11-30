import * as THREE from "three"
import { roomForFurniture } from "../house-navigation"
import { fitPlanCamera } from "../plan-view"
import { roomWallFaces } from "../room-finishes"
import type { Opening, Point2, Project } from "../types"

/** Keep floor coordinates intact, including the distances openings use along each wall. */
export function planShotProject(project: Project, index = -1): Project {
  const model = project.room
  const room = model?.rooms[index]
  if (!model || !room) return project
  const openings: Opening[] = []
  const walls = roomWallFaces(model, room).map(({ wall, from, to }, i) => {
    const id = `plan-wall-${i}`
    const dx = wall.b[0] - wall.a[0]
    const dz = wall.b[1] - wall.a[1]
    const length = Math.hypot(dx, dz)
    const point = (distance: number): Point2 => [
      wall.a[0] + (dx * distance) / length,
      wall.a[1] + (dz * distance) / length,
    ]
    for (const opening of model.openings) {
      if (opening.wallId !== wall.id) continue
      const start = Math.max(from, opening.from)
      const end = Math.min(to, opening.to)
      if (start < end)
        openings.push({
          ...opening,
          wallId: id,
          from: start - from,
          to: end - from,
        })
    }
    return { ...wall, id, a: point(from), b: point(to) }
  })
  return {
    ...project,
    room: { ...model, outline: room.polygon, rooms: [room], walls, openings },
    furniture: project.furniture.filter(
      (item) => roomForFurniture(model.rooms, item) === index
    ),
  }
}

export function planShotCamera(project: Project, aspect: number) {
  const bounds = project.room?.bounds ?? project.dimensions
  const outline = project.room?.outline ?? [
    [0, 0],
    [bounds.width, bounds.depth],
  ]
  const xs = outline.map(([x]) => x),
    zs = outline.map(([, z]) => z)
  const left = Math.min(...xs),
    right = Math.max(...xs),
    near = Math.min(...zs),
    far = Math.max(...zs)
  const x = (left + right - bounds.width) / 2,
    z = (near + far - bounds.depth) / 2
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
  camera.up.set(0, 0, -1)
  camera.position.set(x, 10, z)
  camera.lookAt(x, 0, z)
  fitPlanCamera(camera, right - left, far - near, aspect)
  return camera
}
