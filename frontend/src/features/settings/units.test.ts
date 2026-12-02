import { describe, expect, it } from "vite-plus/test"

import { formatLength } from "./units"

describe("formatLength", () => {
  it("keeps meters with up to two decimals", () => {
    expect(formatLength(2.4, "m")).toBe("2.4 m")
    expect(formatLength(3.456, "m")).toBe("3.46 m")
    expect(formatLength(3, "m")).toBe("3 m")
  })

  it("converts meters to grouped millimeters", () => {
    expect(formatLength(2.4, "mm")).toBe("2,400 mm")
    expect(formatLength(0.0004, "mm")).toBe("0 mm")
    expect(formatLength(12.3456, "mm")).toBe("12,346 mm")
  })

  it("converts meters to feet and inches rounded to the nearest half inch", () => {
    expect(formatLength(2.4, "ft-in")).toBe("7′ 10½″")
    expect(formatLength(0.3048, "ft-in")).toBe("1′ 0″")
    expect(formatLength(1, "ft-in")).toBe("3′ 3½″")
    expect(formatLength(0.1, "ft-in")).toBe("0′ 4″")
  })

  it("carries 12 inches into the next foot", () => {
    expect(formatLength(35.9 * 0.0254, "ft-in")).toBe("3′ 0″")
  })

  it("keeps the sign for negative offsets and refuses non-finite values", () => {
    expect(formatLength(-2.4, "ft-in")).toBe("−7′ 10½″")
    expect(formatLength(-1.5, "m")).toBe("−1.5 m")
    expect(formatLength(Number.NaN, "mm")).toBe("—")
  })
})
