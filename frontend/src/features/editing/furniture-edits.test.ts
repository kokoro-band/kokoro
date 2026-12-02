import { describe, expect, it } from "vite-plus/test"
import { sampleProject } from "../studio/data"
import { makeFurniture } from "../studio/project-api"
import { placementIssues } from "../studio/placement-issues"
import { buildRoomModel } from "../studio/room-builder"
import {
  editFurniture,
  pasteFurniture,
  translateSelection,
} from "./furniture-edits"

const room = buildRoomModel({
  wallHeight: 2.4,
  rooms: [{ id: "room", name: "방", x: 0, z: 0, width: 10, depth: 8 }],
})
const chair = { ...makeFurniture("chair-shell", 2, 2), id: "a" }
const table = { ...makeFurniture("table-oak", 7, 3), id: "b" }
const third = { ...makeFurniture("chair-shell", 5, 6), id: "c" }
const project = { ...sampleProject, room, furniture: [chair, table, third] }

describe("furniture editing", () => {
  it("pastes a copy with a new id in the destination room and clears its lock", () => {
    const target = {
      name: "방",
      polygon: [
        [5, 4],
        [9, 4],
        [9, 7],
        [5, 7],
      ],
    } satisfies (typeof room.rooms)[number]
    const result = pasteFurniture(
      project,
      [{ ...chair, locked: true }],
      () => "copy",
      target,
      [6, 5]
    )
    expect(result).toEqual([{ ...chair, id: "copy", x: 6, z: 5 }])
    expect(
      placementIssues({
        ...project,
        furniture: [...project.furniture, ...result!],
      })
    ).toEqual([])
  })

  it("duplicates into a free spot near the original", () => {
    const [copy] = pasteFurniture(project, [chair], () => "copy")!
    expect(copy.id).toBe("copy")
    expect(Math.hypot(copy.x - chair.x, copy.z - chair.z)).toBeGreaterThan(0.6)
    expect(Math.hypot(copy.x - chair.x, copy.z - chair.z)).toBeLessThan(1)
  })

  it("aligns footprint edges and distributes equal gaps", () => {
    const aligned = editFurniture(project, ["a", "b", "c"], "left")!
    expect(aligned[0].x - 0.325).toBeCloseTo(aligned[1].x - 0.625, 1)
    const distributed = editFurniture(project, ["a", "b", "c"], "distribute")!
    expect(distributed[2].x - aligned[2].x).not.toBe(0)
    expect(placementIssues({ ...project, furniture: distributed })).toEqual([])
  })

  it("moves a chair to the room center and turns its back against the nearest wall", () => {
    expect(editFurniture(project, ["a"], "roomCenter")?.[0]).toMatchObject({
      x: 5,
      z: 4,
    })
    const nearWall = { ...project, furniture: [{ ...chair, x: 1, z: 4 }] }
    const snapped = editFurniture(nearWall, ["a"], "wall")?.[0]
    expect(snapped?.x).toBeLessThan(0.5)
    expect(snapped?.rotation).toBe(90)
  })

  it("locks in a single edit and excludes locked items from group edits", () => {
    const furniture = editFurniture(project, ["a"], "lock")!
    const lockedProject = { ...project, furniture }
    expect(furniture[0].locked).toBe(true)
    expect(editFurniture(lockedProject, ["a", "b"], "delete")).toEqual([
      furniture[0],
      third,
    ])
    expect(
      editFurniture(lockedProject, ["a"], "unlock")?.[0].locked
    ).toBeFalsy()
  })
})

it("preserves group offsets when moving and rotates around the shared center", () => {
  const locked = { ...table, locked: true }
  const scene = { ...project, furniture: [chair, locked, third] }
  const selection = [chair.id, locked.id, third.id]
  expect(translateSelection(scene, selection, chair, 2.5, 2.5)).toEqual([
    { ...chair, x: 2.5, z: 2.5 },
    locked,
    { ...third, x: 5.5, z: 6.5 },
  ])
  const rotated = editFurniture(scene, selection, "rotate")!
  expect(rotated[0]).toMatchObject({ x: 5.5, z: 2.5, rotation: 90 })
  expect(rotated[1]).toBe(locked)
  expect(rotated[2]).toMatchObject({ x: 1.5, z: 5.5, rotation: 90 })
})
