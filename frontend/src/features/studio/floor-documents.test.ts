import { describe, expect, it } from "vite-plus/test"

import { projectStats } from "@/features/home/workspace-store"

import { sampleProject } from "./data"
import { buildEstimate } from "./estimate"
import { addFloor, switchFloor } from "./floors"
import { buildSpecification } from "./specification"
import type { Furniture, Project } from "./types"

const bed: Furniture = {
  id: "upstairs-bed",
  catalogId: "bed-day",
  name: "플랫폼 침대",
  category: "침대",
  x: 1.5,
  z: 1.5,
  rotation: 0,
  color: "#C8B8A0",
}

function twoFloors(): Project {
  const { project, floorId } = addFloor(structuredClone(sampleProject), {
    copyOutline: true,
  })
  return { ...switchFloor(project, floorId), furniture: [bed] }
}

describe("documents for several floors", () => {
  it("keeps one-floor estimates as before", () => {
    const estimate = buildEstimate(sampleProject)
    expect(estimate.floors).toEqual([])
    expect(estimate.sections.every((section) => !section.floorId)).toBe(true)
  })

  it("groups estimate sections by floor with a subtotal per floor", () => {
    const project = twoFloors()
    const estimate = buildEstimate(project)
    const single = buildEstimate(sampleProject)
    expect(estimate.floors.map((floor) => floor.name)).toEqual(["1층", "2층"])
    const [lower, upper] = estimate.floors
    expect(lower.subtotal).toBe(single.subtotal)
    expect(upper.subtotal).toBeGreaterThan(0)
    expect(lower.subtotal + upper.subtotal).toBe(estimate.subtotal)

    const upperSections = estimate.sections.filter(
      (section) => section.floorId === upper.id
    )
    expect(upperSections.length).toBeGreaterThan(0)
    expect(
      upperSections.every((section) => section.title.startsWith("2층 · "))
    ).toBe(true)
    expect(
      upperSections.flatMap((section) => section.lines).map((line) => line.id)
    ).toContainEqual(expect.stringContaining("bed-day"))
    const ids = estimate.sections.map((section) => section.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("does not report an area when no floor has a plan", () => {
    const blank = { ...structuredClone(sampleProject), room: undefined }
    expect(buildSpecification(blank).overview.area).toBeNull()
    const { project } = addFloor(blank, { copyOutline: false })
    expect(buildSpecification(project).overview.area).toBeNull()
  })

  it("leaves a blank floor out of the measured area", () => {
    const { project } = addFloor(structuredClone(sampleProject), {
      copyOutline: false,
    })
    const spec = buildSpecification(project)
    const single = buildSpecification(sampleProject)
    expect(spec.overview.area).toBe(single.overview.area)
    expect(spec.floors.map((floor) => floor.area)).toEqual([
      single.overview.area,
      null,
    ])
  })

  it("adds every floor to the specification and lists each floor", () => {
    const spec = buildSpecification(twoFloors())
    const single = buildSpecification(sampleProject)
    expect(single.floors).toEqual([])
    expect(spec.floors.map((floor) => floor.name)).toEqual(["1층", "2층"])
    expect(spec.floors[1].elevation).toBeCloseTo(sampleProject.room!.wallHeight)
    expect(spec.overview.furnitureCount).toBe(
      sampleProject.furniture.length + 1
    )
    expect(spec.overview.area).toBeCloseTo(single.overview.area! * 2)
    expect(spec.rooms[0].name).toMatch(/^1층 · /)
    expect(spec.rooms.at(-1)!.name).toMatch(/^2층 · /)
    expect(
      spec.furnitureSchedule.find((row) => row.catalogId === "bed-day")?.count
    ).toBe(1)
  })

  it("sums every floor in home card stats", () => {
    const single = projectStats(sampleProject)
    const stats = projectStats(twoFloors())
    expect(stats.furnitureCount).toBe(single.furnitureCount + 1)
    expect(stats.roomCount).toBe(single.roomCount * 2)
    expect(stats.areaSquareMeters).toBeCloseTo(single.areaSquareMeters! * 2, 0)
    expect(stats.estimatedCost).toBeGreaterThan(single.estimatedCost)
    expect(stats.floorCount).toBe(2)
  })
})
