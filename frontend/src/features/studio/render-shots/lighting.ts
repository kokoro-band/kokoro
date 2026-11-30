import { Color, MathUtils } from "three"
import type { ShotLighting, ShotSettings } from "./types"

const presets = {
  day: {
    sky: "#ecf0f1",
    sun: "#fff4de",
    ground: "#c8c4b9",
    position: [-4, 9, -4],
  },
  morning: {
    sky: "#e2eef7",
    sun: "#ffe1aa",
    ground: "#c0beb1",
    position: [-7, 5, 2],
  },
  sunset: {
    sky: "#efcbb8",
    sun: "#ffb274",
    ground: "#bba6a6",
    position: [7, 3, -3],
  },
}

export const temperatureRange = {
  min: 2700,
  neutral: 6500,
  max: 8500,
  step: 100,
}

function lightColor(kelvin: number) {
  const { min, neutral, max } = temperatureRange
  const value = MathUtils.clamp(kelvin, min, max)
  // These tints approximate the appearance of warmer and cooler room light.
  const white = new Color("#fff6e8")
  const tint = new Color(value < neutral ? "#ffb875" : "#b9d2ff")
  const span = value < neutral ? neutral - min : max - neutral
  return "#" + white.lerp(tint, Math.abs(value - neutral) / span).getHexString()
}

export function presetLighting(time: ShotSettings["time"]): ShotLighting {
  const [x, y, z] = presets[time].position
  const toDegrees = 180 / Math.PI
  return {
    azimuth: (Math.atan2(x, -z) * toDegrees + 360) % 360,
    elevation: Math.atan2(y, Math.hypot(x, z)) * toDegrees,
    sunlight: 100,
    ambient: 100,
  }
}

export function renderLighting(
  settings: Pick<ShotSettings, "time" | "lighting">
) {
  const preset = presets[settings.time]
  const controls = settings.lighting
  const roomLight = "#fffaf0"
  if (!controls)
    return { ...preset, roomLight, sunIntensity: 2.2, ambientIntensity: 1.9 }

  const tint =
    controls.colorTemperature === undefined
      ? undefined
      : lightColor(controls.colorTemperature)

  // North points to the top of the plan (-Z); east is +X.
  const radians = Math.PI / 180
  const direction = controls.azimuth * radians
  const height = controls.elevation * radians
  const distance = Math.hypot(...preset.position)
  const horizontal = Math.cos(height) * distance
  return {
    ...preset,
    sun: tint ?? preset.sun,
    roomLight: tint ?? roomLight,
    position: [
      Math.sin(direction) * horizontal,
      Math.sin(height) * distance,
      -Math.cos(direction) * horizontal,
    ],
    sunIntensity: (2.2 * controls.sunlight) / 100,
    ambientIntensity: (1.9 * controls.ambient) / 100,
  }
}
