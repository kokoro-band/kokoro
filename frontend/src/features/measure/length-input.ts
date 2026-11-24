import { formatLength, type LengthUnit } from "@/features/settings/units"

const inchesToMeters = 0.0254

export function lengthInputValue(meters: number, unit: LengthUnit) {
  if (unit === "mm") return String(Math.round(meters * 1000))
  return formatLength(meters, unit)
}

export function parseLengthInput(text: string, unit: LengthUnit) {
  const trimmed = text.trim()
  if (!trimmed) return NaN
  if (unit === "m") return Number(trimmed.replace(",", "."))
  if (unit === "mm") {
    if (!/^[+-]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(trimmed)) return NaN
    return Number(trimmed.replaceAll(",", "")) / 1000
  }

  const normalized = trimmed
    .replace("−", "-")
    .replace("′", "'")
    .replace("″", '"')
    .replace("½", ".5")
    .replace(",", ".")
  const match =
    /^(-)?\s*(?:(\d+)\s*'\s*)?(?:(\d+(?:\.\d+)?|\.\d+)\s*"?)?$/.exec(normalized)
  if (!match || (match[2] === undefined && match[3] === undefined)) return NaN
  const inches = Number(match[2] ?? 0) * 12 + Number(match[3] ?? 0)
  return (match[1] ? -inches : inches) * inchesToMeters
}
