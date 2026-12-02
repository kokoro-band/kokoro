import { describe, expect, it } from "vite-plus/test"
import { sampleProject } from "./data"
import { structureDraftKey } from "./structure-draft-key"

describe("structure draft key", () => {
  it("restarts the draft on another floor even when both floors are blank", () => {
    const blank = { ...structuredClone(sampleProject), room: undefined }
    const lower = structureDraftKey({ ...blank, activeFloorId: "floor-1" }, 0)
    const upper = structureDraftKey({ ...blank, activeFloorId: "floor-up" }, 0)
    expect(lower).not.toBe(upper)
    expect(structureDraftKey({ ...blank, furniture: [] }, 0)).toBe(lower)
  })

  it("restarts a blank draft when the floor height changes", () => {
    const blank = { ...structuredClone(sampleProject), room: undefined }
    expect(structureDraftKey(blank, 0)).not.toBe(
      structureDraftKey(
        { ...blank, dimensions: { ...blank.dimensions, height: 1.8 } },
        0
      )
    )
  })
})
