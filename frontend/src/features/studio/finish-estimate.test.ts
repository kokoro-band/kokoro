import { describe, expect, it } from "vite-plus/test"

import { sampleProject } from "./data"
import { buildEstimate, estimateSectionId } from "./estimate"
import { finishById } from "./finish-data"
import { finishEstimateLines } from "./finish-estimate"
import { finishRoom } from "./finish-fixture.test-data"

function price(id: string) {
  const item = finishById(id)
  if (!item) throw new Error(`finish ${id} missing`)
  return item.price
}

describe("finishEstimateLines", () => {
  it("prices floor area and wall area without openings for each finished room", () => {
    const lines = finishEstimateLines({ ...sampleProject, room: finishRoom })
    expect(lines).toEqual([
      expect.objectContaining({
        sectionId: estimateSectionId(0),
        kind: "finish",
        unit: "㎡",
        name: "북쪽 방 바닥",
        spec: "강마루 오크",
        quantity: 8,
        unitPrice: price("oak-plank"),
        amount: 8 * price("oak-plank"),
      }),
      expect.objectContaining({
        sectionId: estimateSectionId(0),
        name: "북쪽 방 벽",
        spec: "세이지 페인트",
        quantity: 27,
        amount: 27 * price("sage-paint"),
      }),
      expect.objectContaining({
        sectionId: estimateSectionId(1),
        spec: "포세린 타일 그레이",
      }),
      expect.objectContaining({
        sectionId: estimateSectionId(1),
        spec: "화이트 페인트",
      }),
    ])
  })

  it("adds nothing for rooms without finishes or projects without a room", () => {
    expect(finishEstimateLines(sampleProject)).toEqual([])
    expect(finishEstimateLines({ ...sampleProject, room: undefined })).toEqual(
      []
    )
  })

  it("rounds area to 0.01 ㎡ and amounts to the won", () => {
    const room = structuredClone(finishRoom)
    room.wallHeight = 2.333
    room.openings = []
    const [, wall] = finishEstimateLines({ ...sampleProject, room })
    expect(wall.quantity).toBe(28)
    expect(Number.isInteger(wall.amount)).toBe(true)
  })
})

it("joins the registered finish lines to the estimate sections and total", () => {
  const project = { ...sampleProject, room: finishRoom, furniture: [] }
  const estimate = buildEstimate(project)
  expect(estimate.sections.map((section) => section.title)).toEqual([
    "북쪽 방",
    "남쪽 방",
  ])
  expect(estimate.total).toBe(
    8 * (price("oak-plank") + price("gray-porcelain")) +
      27 * (price("sage-paint") + price("white-paint"))
  )
})
