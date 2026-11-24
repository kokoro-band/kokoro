import { describe, expect, it } from "vite-plus/test"

import { finishById } from "@/features/studio/finish-data"
import { interiorStyles } from "@/features/home/types"
import {
  budgetRanges,
  emptyBrief,
  recommendFromBrief,
  stylePalettes,
} from "./brief"

describe("general brief recommendations", () => {
  it("picks templates that match the chosen style and space", () => {
    const result = recommendFromBrief({
      ...emptyBrief,
      style: "미니멀",
      space: "거실",
    })
    expect(result.templates.length).toBeGreaterThan(0)
    expect(result.templates[0].space).toBe("거실")
    expect(result.templates[0].styles).toContain("미니멀")
  })

  it("lets typed words add conditions the form left empty", () => {
    const result = recommendFromBrief({ ...emptyBrief, note: "신혼 모던 침실" })
    expect(result.templates[0].space).toBe("침실")
    expect(result.signals).toEqual(
      expect.arrayContaining(["신혼부부", "모던", "침실"])
    )
  })

  it("prefers the form choice over the typed words", () => {
    const result = recommendFromBrief({
      ...emptyBrief,
      style: "내추럴",
      note: "빈티지",
    })
    expect(result.style).toBe("내추럴")
    expect(result.palette.floor.id).toBe(stylePalettes["내추럴"].floor)
  })

  it("recommends a typical plan only when a size is known", () => {
    expect(recommendFromBrief(emptyBrief).planType).toBeNull()
    const sized = recommendFromBrief({ ...emptyBrief, areaPyeong: 34 })
    expect(sized.planType?.code).toBe("84A")
  })

  it("has a real floor and wall finish for every style", () => {
    for (const style of interiorStyles) {
      const palette = stylePalettes[style]
      expect(finishById(palette.floor)?.kind, style).toBe("floor")
      expect(finishById(palette.wall)?.kind, style).toBe("wall")
    }
  })

  it("adds furniture example prices and finishes over the plan area", () => {
    const result = recommendFromBrief({
      ...emptyBrief,
      style: "모던",
      areaPyeong: 34,
    })
    const { budget } = result
    expect(budget.furniture).toBeGreaterThan(0)
    expect(budget.finish).toBeGreaterThan(0)
    expect(budget.total).toBe(budget.furniture + budget.finish)
    expect(budget.low).toBeLessThan(budget.total)
    expect(budget.high).toBeGreaterThan(budget.total)
    expect(budget.finish).toBeGreaterThan(
      result.palette.floor.price *
        (result.planType?.exclusiveSquareMeters ?? 0) *
        0.5
    )
  })

  it("explains how the result was chosen, including the budget fit", () => {
    const result = recommendFromBrief({
      ...emptyBrief,
      style: "럭셔리",
      areaPyeong: 34,
      budget: budgetRanges[0].id,
    })
    expect(result.reasons.join(" ")).toMatch(/예시 가격/)
    expect(result.reasons.join(" ")).toMatch(/예산.*넘/)
  })
})
