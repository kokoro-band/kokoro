import { describe, expect, it } from "vite-plus/test"
import { sampleProject } from "@/features/studio/data"
import { roomArea } from "@/features/studio/house-navigation"
import { parseStoredProject } from "@/features/studio/project-validation"
import {
  buildRoomModel,
  draftFromModel,
  exteriorThickness,
} from "@/features/studio/room-builder"
import type { RoomModel } from "@/features/studio/types"
import { formatArea, planTypeById, planTypeRoom, planTypes } from "./plan-types"

const basic = { variant: "basic", mirrorX: false, mirrorZ: false } as const
const area = (room: RoomModel, name: string) =>
  room.rooms
    .filter((label) => label.name === name)
    .reduce((sum, label) => sum + roomArea(label), 0)

describe("representative plans", () => {
  it("includes distinctive Korean floor plans and converts exclusive area", () => {
    expect(planTypes.map(({ code }) => code)).toEqual(
      expect.arrayContaining(["49A", "59A", "59B", "74A", "84A", "84B", "114A"])
    )
    expect(
      planTypes.some(({ propertyType }) => propertyType === "오피스텔")
    ).toBe(true)
    expect(
      planTypes.some(({ propertyType }) => propertyType === "빌라 & 연립")
    ).toBe(true)
    expect(planTypeById(planTypes[0].id)).toBe(planTypes[0])
    expect(planTypeById("unknown")).toBeUndefined()
    expect(formatArea(84)).toEqual({ pyeong: 25.4, squareMeters: 84 })
    const slab = planTypeRoom(
      planTypes.find(({ code }) => code === "59A")!,
      basic
    )
    const tower = planTypeRoom(
      planTypes.find(({ code }) => code === "59B")!,
      basic
    )
    expect(slab.outline).not.toEqual(tower.outline)
  })

  it("keeps service balconies outside exclusive area and expands their adjoining rooms", () => {
    expect(planTypes.length).toBeGreaterThanOrEqual(8)
    for (const type of planTypes) {
      const room = planTypeRoom(type, basic)
      const expanded = planTypeRoom(type, { ...basic, variant: "expanded" })
      expect(
        room.rooms.filter(({ name }) => name.startsWith("욕실"))
      ).toHaveLength(type.bathroomCount)
      const exclusive = room.rooms
        .filter(({ name }) => name !== "발코니")
        .reduce((sum, label) => sum + roomArea(label), 0)
      expect(Math.abs(exclusive - type.exclusiveSquareMeters)).toBeLessThan(
        type.exclusiveSquareMeters * 0.12
      )
      expect(
        type.supplySquareMeters / type.exclusiveSquareMeters
      ).toBeGreaterThanOrEqual(1.3)
      expect(
        type.supplySquareMeters / type.exclusiveSquareMeters
      ).toBeLessThanOrEqual(1.4)
      expect(area(room, "발코니")).toBeGreaterThan(0)
      expect(area(expanded, "발코니")).toBe(0)
      expect(area(expanded, "거실")).toBeGreaterThan(area(room, "거실"))
      expect(
        expanded.rooms.reduce((sum, label) => sum + roomArea(label), 0)
      ).toBeCloseTo(exclusive + area(room, "발코니"))
      for (const variant of [
        room,
        expanded,
        planTypeRoom(type, { ...basic, mirrorX: true, mirrorZ: true }),
      ]) {
        expect(
          parseStoredProject({ ...sampleProject, room: variant }).room?.rooms
        ).toEqual(variant.rooms)
        const exterior = new Set(
          variant.walls
            .filter((wall) => wall.thickness === exteriorThickness)
            .map((wall) => wall.id)
        )
        expect(
          variant.openings.some(
            ({ type, wallId }) => type === "door" && exterior.has(wallId)
          )
        ).toBe(true)
        expect(
          variant.openings.some(
            ({ type, wallId }) => type === "door" && !exterior.has(wallId)
          )
        ).toBe(true)
        expect(
          variant.openings.some(
            ({ type, wallId }) => type === "window" && exterior.has(wallId)
          )
        ).toBe(true)
        expect(
          buildRoomModel(draftFromModel(variant), variant.openings).openings
        ).toHaveLength(variant.openings.length)
      }
    }
  })
})
