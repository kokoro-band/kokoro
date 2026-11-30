import { describe, expect, it } from "vite-plus/test"

import { presetLighting, renderLighting } from "./lighting"

describe("lighting a render", () => {
  it.each(["morning", "day", "sunset"] as const)(
    "keeps the direction and brightness of %s when opening its controls",
    (time) => {
      const original = renderLighting({ time })
      const manual = renderLighting({ time, lighting: presetLighting(time) })
      original.position.forEach((value, axis) =>
        expect(manual.position[axis]).toBeCloseTo(value, 8)
      )
      expect(manual.sunIntensity).toBe(original.sunIntensity)
      expect(manual.ambientIntensity).toBe(original.ambientIntensity)
      expect(manual.sky).toBe(original.sky)
    }
  )

  it("uses plan north and east and leaves room light independent of sunlight", () => {
    const time = "day"
    const lighting = { azimuth: 0, elevation: 45, sunlight: 0, ambient: 150 }
    const north = renderLighting({ time, lighting })
    const east = renderLighting({
      time,
      lighting: { ...lighting, azimuth: 90 },
    })
    expect(north.position[0]).toBeCloseTo(0)
    expect(north.position[1]).toBeGreaterThan(0)
    expect(north.position[2]).toBeCloseTo(-north.position[1])
    expect(east.position[0]).toBeCloseTo(north.position[1])
    expect(east.position[2]).toBeCloseTo(0)
    expect(east.sunIntensity).toBe(0)
    expect(east.ambientIntensity).toBeCloseTo(1.9 * 1.5)
  })
})
