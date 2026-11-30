import { describe, expect, it } from "vite-plus/test"

import { sampleProject } from "./data"
import {
  addFloor,
  canonicalProject,
  deleteFloor,
  floorEntries,
  totalFurnitureCount,
  floorList,
  moveFloor,
  projectOnFloor,
  renameFloor,
  setFloorHeight,
  switchFloor,
} from "./floors"
import type { Furniture, Project } from "./types"

const sofa: Furniture = {
  id: "upstairs-sofa",
  catalogId: "sofa-cloud",
  name: "클라우드 소파",
  category: "소파",
  x: 2,
  z: 2,
  rotation: 0,
  color: "#D8C8B8",
}

function legacy(): Project {
  return structuredClone(sampleProject)
}

function twoFloors() {
  const { project, floorId } = addFloor(legacy(), { copyOutline: false })
  return { project, upper: floorId }
}

describe("project floors", () => {
  it("keeps an imported upper floor elevation when switching or renaming and blocks deleting locked furniture", () => {
    const { project, upper } = twoFloors()
    project.floors![1] = {
      ...project.floors![1],
      elevation: 3.85,
      furniture: [{ ...sofa, locked: true }],
    }
    const entered = switchFloor(project, upper)
    expect(
      canonicalProject(renameFloor(entered, upper, "다락")).floors![1].elevation
    ).toBe(3.85)
    expect(() => deleteFloor(entered, upper)).toThrow("잠금")
    const { project: extended } = addFloor(entered, { copyOutline: true })
    expect(extended.floors![1].elevation).toBe(3.85)
    expect(extended.floors![2].elevation).toBe(6.25)
  })

  it("counts every floor once before and after selecting a different floor", () => {
    const house = legacy()
    expect(totalFurnitureCount(house)).toBe(house.furniture.length)
    const { project, floorId } = addFloor(
      { ...house, furniture: [] },
      { copyOutline: false }
    )
    const upper = { ...switchFloor(project, floorId), furniture: [sofa] }
    expect(totalFurnitureCount(upper)).toBe(1)
    expect(totalFurnitureCount(canonicalProject(upper))).toBe(1)
    const lower = {
      ...switchFloor(upper, "floor-1"),
      furniture: house.furniture,
    }
    expect(totalFurnitureCount(lower)).toBe(house.furniture.length + 1)
    expect(totalFurnitureCount(switchFloor(lower, floorId))).toBe(
      house.furniture.length + 1
    )
  })

  it("reads an old save as one floor without changing it", () => {
    const project = legacy()
    const before = JSON.stringify(project)
    expect(floorList(project)).toEqual([
      {
        id: "floor-1",
        name: "1층",
        elevation: 0,
        height: project.room!.wallHeight,
      },
    ])
    expect(canonicalProject(project)).toEqual(project)
    expect(projectOnFloor(project, undefined)).toBe(project)
    expect(JSON.stringify(project)).toBe(before)
    expect("floors" in canonicalProject(project)).toBe(false)
  })

  it("adds an empty floor stacked on top and keeps the first floor in room and furniture", () => {
    const base = legacy()
    const { project, upper } = twoFloors()
    expect(floorList(project).map((floor) => floor.name)).toEqual([
      "1층",
      "2층",
    ])
    const [first, second] = floorList(project)
    expect(second.id).toBe(upper)
    expect(second.elevation).toBeCloseTo(base.room!.wallHeight)
    expect(second.room).toBeUndefined()
    expect(second.furniture).toEqual([])
    expect(first.room).toBeUndefined()
    expect(project.room).toEqual(base.room)
    expect(project.furniture).toEqual(base.furniture)
  })

  it("can copy the selected floor's structure without openings, finishes or furniture", () => {
    const { project, floorId } = addFloor(legacy(), { copyOutline: true })
    const copied = floorList(project).find((floor) => floor.id === floorId)!
    expect(copied.room!.outline).toEqual(project.room!.outline)
    expect(copied.room!.walls).toEqual(project.room!.walls)
    expect(copied.room!.openings).toEqual([])
    expect(copied.room!.rooms.every((room) => !room.finish)).toBe(true)
    expect(copied.furniture).toEqual([])
  })

  it("keeps each floor's furniture separate when switching floors", () => {
    const { project, upper } = twoFloors()
    const onUpper = switchFloor(project, upper)
    expect(onUpper.activeFloorId).toBe(upper)
    expect(onUpper.furniture).toEqual([])
    expect(onUpper.room).toBeUndefined()

    const edited = { ...onUpper, furniture: [sofa] }
    const back = switchFloor(edited, "floor-1")
    expect(back.furniture).toEqual(legacy().furniture)
    expect(floorEntries(back).map((entry) => entry.furniture.length)).toEqual([
      legacy().furniture.length,
      1,
    ])

    const canonical = canonicalProject(edited)
    expect(canonical.activeFloorId).toBeUndefined()
    expect(canonical.furniture).toEqual(legacy().furniture)
    expect(canonical.floors![1].furniture).toEqual([sofa])
    expect(canonical.floors![0].furniture).toBeUndefined()
    expect(projectOnFloor(canonical, upper).furniture).toEqual([sofa])
  })

  it("renames, reorders and restacks floors", () => {
    const { project, upper } = twoFloors()
    const renamed = renameFloor(project, upper, "  다락  ")
    expect(floorList(renamed)[1].name).toBe("다락")
    expect(() => renameFloor(project, upper, "   ")).toThrow()

    const moved = moveFloor(renamed, upper, -1)
    expect(floorList(moved).map((floor) => floor.name)).toEqual(["다락", "1층"])
    expect(moved.furniture).toEqual(legacy().furniture)
    const canonical = canonicalProject(moved)
    expect(canonical.furniture).toEqual([])
    expect(canonical.room).toBeUndefined()
    expect(canonical.floors![1].furniture).toEqual(legacy().furniture)
    expect(canonical.floors!.map((floor) => floor.elevation)).toEqual([
      0,
      floorList(moved)[0].height,
    ])
  })

  it("sets a floor height in meters and restacks the floors above", () => {
    const { project } = twoFloors()
    const lowered = setFloorHeight(project, "floor-1", 2.3)
    expect(lowered.room!.wallHeight).toBe(2.3)
    expect(floorList(lowered)[0].height).toBe(2.3)
    expect(floorList(lowered)[1].elevation).toBe(2.3)
    expect(() => setFloorHeight(project, "floor-1", 0.2)).toThrow()
    expect(() => setFloorHeight(project, "floor-1", 1.5)).toThrow("2.1 m 이상")
  })

  it("names a minimum height that the field accepts", () => {
    const { project } = twoFloors()
    const room = structuredClone(project.room!)
    room.openings[0] = { ...room.openings[0], top: 2.1041 }
    const tall = { ...project, room }
    expect(() => setFloorHeight(tall, "floor-1", 2.1)).toThrow("2.105 m 이상")
    expect(() => setFloorHeight(tall, "floor-1", 2.105)).not.toThrow()
    room.openings = [{ ...room.openings[0], top: 2.007 }]
    expect(() =>
      setFloorHeight({ ...project, room }, "floor-1", 2.006)
    ).toThrow("2.007 m 이상")
  })

  it("deletes a floor, moving the selection when the selected floor goes", () => {
    const { project, upper } = twoFloors()
    const onUpper = switchFloor({ ...project }, upper)
    const withoutUpper = deleteFloor({ ...onUpper, furniture: [sofa] }, upper)
    expect(floorList(withoutUpper)).toHaveLength(1)
    expect(withoutUpper.activeFloorId).toBe("floor-1")
    expect(withoutUpper.furniture).toEqual(legacy().furniture)

    const withoutBase = deleteFloor(
      switchFloor({ ...onUpper, furniture: [sofa] }, "floor-1"),
      "floor-1"
    )
    expect(withoutBase.activeFloorId).toBe(upper)
    expect(withoutBase.furniture).toEqual([sofa])
    expect(canonicalProject(withoutBase).furniture).toEqual([sofa])
    expect(floorList(withoutBase)[0].elevation).toBe(0)
    expect(() => deleteFloor(withoutBase, upper)).toThrow()
  })
})
