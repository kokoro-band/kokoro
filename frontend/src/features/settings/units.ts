/** Length units a person can pick in 설정. Models always store meters. */
export const lengthUnits = ["m", "mm", "ft-in"] as const
export type LengthUnit = (typeof lengthUnits)[number]

export const lengthUnitLabels: Record<LengthUnit, string> = {
  m: "미터 (m)",
  mm: "밀리미터 (mm)",
  "ft-in": "피트·인치 (ft·in)",
}

const metersPerInch = 0.0254
const minus = "−"
const meterFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 2,
  useGrouping: false,
})
const millimeterFormat = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
})

export function formatLength(meters: number, unit: LengthUnit) {
  if (!Number.isFinite(meters)) return "—"
  const sign = meters < 0 ? minus : ""
  const size = Math.abs(meters)
  switch (unit) {
    case "m":
      return `${sign}${meterFormat.format(size)} m`
    case "mm": {
      const rounded = Math.round(size * 1000)
      return `${rounded === 0 ? "" : sign}${millimeterFormat.format(rounded)} mm`
    }
    case "ft-in": {
      const halfInches = Math.round((size / metersPerInch) * 2)
      const feet = Math.floor(halfInches / 24)
      const rest = halfInches - feet * 24
      const inches = Math.floor(rest / 2)
      const half = rest % 2 === 1 ? "½" : ""
      return `${halfInches === 0 ? "" : sign}${feet}′ ${inches}${half}″`
    }
  }
}

export function isLengthUnit(value: unknown): value is LengthUnit {
  return lengthUnits.some((unit) => unit === value)
}
