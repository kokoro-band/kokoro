import { Vector3 } from "three"
import { expect, it } from "vite-plus/test"
import { sampleProject } from "../data"
import type { Project, RoomLabel } from "../types"
import { planShotCamera, planShotProject } from "./plan"

const elbow: RoomLabel = {
  name: "작업방",
  polygon: [
    [4, 1],
    [10, 1],
    [10, 3],
    [7, 3],
    [7, 6],
    [4, 6],
  ],
}

it("exports an offset L-shaped room with its own furniture and clipped openings in a reversed wall", () => {
  const opening = {
    type: "window" as const,
    bottom: 0.8,
    top: 2,
    wallId: "top",
  }
  const project: Project = {
    ...sampleProject,
    room: {
      ...sampleProject.room!,
      bounds: { width: 12, depth: 7 },
      outline: [
        [0, 0],
        [12, 0],
        [12, 7],
        [0, 7],
      ],
      rooms: [elbow],
      walls: [{ id: "top", a: [12, 1], b: [0, 1], thickness: 0.2 }],
      openings: [
        { ...opening, id: "inside", from: 3, to: 4 },
        { ...opening, id: "outside", from: 0, to: 1 },
        { ...opening, id: "partial", from: 7.5, to: 8.5 },
      ],
    },
    furniture: [
      { ...sampleProject.furniture[0], id: "inside", x: 5, z: 4, rotation: 75 },
      { ...sampleProject.furniture[0], id: "in-notch", x: 9, z: 5 },
    ],
  }
  const before = structuredClone(project)
  const scoped = planShotProject(project, 0)
  expect(scoped.room!.bounds).toEqual(project.room!.bounds)
  expect(scoped.room!.outline).toEqual(elbow.polygon)
  expect(scoped.furniture).toEqual([project.furniture[0]])
  const wall = scoped.room!.walls[0]
  expect(wall.a).toEqual([10, 1])
  expect(wall.b).toEqual([4, 1])
  expect(scoped.room!.openings).toEqual([
    { ...opening, id: "inside", wallId: wall.id, from: 1, to: 2 },
    { ...opening, id: "partial", wallId: wall.id, from: 5.5, to: 6 },
  ])
  for (const aspect of [16 / 9, 9 / 16]) {
    const camera = planShotCamera(scoped, aspect)
    camera.updateMatrixWorld()
    for (const [x, z] of elbow.polygon) {
      const projected = new Vector3(x - 6, 0, z - 3.5).project(camera)
      expect(Math.abs(projected.x)).toBeLessThan(1)
      expect(Math.abs(projected.y)).toBeLessThan(1)
    }
    expect(new Vector3(1, 0, 0).project(camera).x).toBeCloseTo(0)
    expect(new Vector3(1, 0, 0).project(camera).y).toBeCloseTo(0)
  }
  expect(planShotProject(project, -1)).toBe(project)
  expect(project).toEqual(before)
})
