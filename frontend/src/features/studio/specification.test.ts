import { describe, expect, it } from "vite-plus/test"

import { catalog, sampleProject } from "./data"
import { buildSpecification } from "./specification"
import type { Project } from "./types"

describe("buildSpecification", () => {
  const spec = buildSpecification(sampleProject)

  it("summarizes the sample house", () => {
    expect(spec.overview).toMatchObject({
      name: "성수동 단독주택",
      wallHeight: 2.4,
      bounds: { width: 10.4, depth: 6.4 },
      roomCount: 10,
      doorCount: 8,
      windowCount: 8,
      furnitureCount: sampleProject.furniture.length,
    })
    // 10.4 × 6.4에서 오른쪽 아래 두 칸(7.5㎡ + 2.1㎡)을 뺀 외곽선 넓이
    expect(spec.overview.area).toBeCloseTo(56.96, 2)
    expect(spec.overview.areaPyeong).toBeCloseTo(56.96 / 3.3058, 2)
  })

  it("lists rooms with area, perimeter, openings and placed furniture", () => {
    expect(spec.rooms.map((room) => room.name)).toEqual(
      sampleProject.room?.rooms.map((room) => room.name)
    )
    const living = spec.rooms.find((room) => room.name === "거실")
    expect(living).toBeDefined()
    expect(living?.area).toBeCloseTo(12.16, 2)
    expect(living?.areaPyeong).toBeCloseTo(12.16 / 3.3058, 2)
    expect(living?.perimeter).toBeCloseTo(14, 2)
    expect(living?.doors).toBe(2)
    expect(living?.windows).toBe(1)
    expect(living?.furniture.map((item) => item.name)).toEqual([
      "클라우드 소파",
      "오크 테이블",
      "셸 체어",
      "올리브 화분",
    ])
    expect(living?.furniture[2]).toMatchObject({
      width: catalog.find((item) => item.id === "chair-shell")?.width,
      rotation: 25,
    })
    expect(spec.outsideFurniture).toEqual([])
  })

  it("describes each opening with its rooms, wall side and size", () => {
    expect(spec.openings).toHaveLength(16)
    expect(
      spec.openings.find((item) => item.id === "door-entry-living")
    ).toMatchObject({
      type: "door",
      typeLabel: "문",
      rooms: ["거실", "현관"],
      side: "내벽",
      bottom: 0,
      top: 2.1,
    })
    const front = spec.openings.find((item) => item.id === "door-front")
    expect(front).toMatchObject({ rooms: ["현관"], side: "외벽" })
    expect(front?.width).toBeCloseTo(1, 5)
    const window = spec.openings.find((item) => item.id === "win-living")
    expect(window).toMatchObject({
      typeLabel: "창",
      rooms: ["거실"],
      side: "외벽",
      bottom: 0.4,
      top: 2.1,
    })
    expect(window?.width).toBeCloseTo(2.4, 5)
  })

  it("schedules furniture by catalog id with counts", () => {
    const project: Project = {
      ...sampleProject,
      furniture: [
        ...sampleProject.furniture,
        { ...sampleProject.furniture[2], id: "chair-02", x: 1, z: 4 },
      ],
    }
    const schedule = buildSpecification(project).furnitureSchedule
    expect(schedule.map((row) => [row.catalogId, row.count])).toEqual(
      sampleProject.furniture.map(({ catalogId }) => [
        catalogId,
        catalogId === "chair-shell" ? 2 : 1,
      ])
    )
    expect(schedule[0]).toMatchObject({
      name: "클라우드 소파",
      category: "소파",
      width: 2.2,
      depth: 0.92,
    })
  })

  it("keeps furniture outside rooms and works without a room model", () => {
    const outside = buildSpecification({
      ...sampleProject,
      furniture: [{ ...sampleProject.furniture[0], x: 9.5, z: 6 }],
    })
    expect(outside.outsideFurniture.map((item) => item.id)).toEqual(["sofa-01"])

    const bare = buildSpecification({
      ...sampleProject,
      room: undefined,
      dimensions: { width: 5, depth: 4, height: 2.5 },
    })
    expect(bare.overview).toMatchObject({
      area: null,
      wallHeight: 2.5,
      bounds: { width: 5, depth: 4 },
      roomCount: 0,
      doorCount: 0,
      windowCount: 0,
    })
    expect(bare.rooms).toEqual([])
    expect(bare.outsideFurniture).toHaveLength(sampleProject.furniture.length)
  })
})
