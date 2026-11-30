import { presetLighting, temperatureRange } from "./lighting"
import type { ShotLighting, ShotSettings } from "./types"

const sliders = [
  { key: "azimuth", name: "햇빛 방향", min: 0, max: 359, unit: "°" },
  { key: "elevation", name: "햇빛 높이", min: 5, max: 90, unit: "°" },
  { key: "sunlight", name: "햇빛 밝기", min: 0, max: 200, unit: "%" },
  { key: "ambient", name: "실내 밝기", min: 0, max: 200, unit: "%" },
] as const

export function LightingControls({
  settings,
  onChange,
}: {
  settings: ShotSettings
  onChange: (next?: ShotLighting) => void
}) {
  const values = settings.lighting ?? presetLighting(settings.time)
  const kelvin = values.colorTemperature
  const temperatureLabel = kelvin === undefined ? "시간대 기본" : kelvin + " K"
  return (
    <details className="shot-lighting">
      <summary>조명 조절</summary>
      <div className="shot-lighting-controls">
        <small>도면 위가 0°이고 오른쪽이 90°예요.</small>
        {sliders.map(({ key, name, min, max, unit }) => {
          const value = Math.round(values[key])
          return (
            <label key={key}>
              <span>
                {name}
                <span>
                  {value}
                  {unit}
                </span>
              </span>
              <input
                type="range"
                aria-label={name}
                aria-valuetext={value + unit}
                min={min}
                max={max}
                value={value}
                onChange={(e) =>
                  onChange({ ...values, [key]: e.target.valueAsNumber })
                }
              />
            </label>
          )
        })}
        <label>
          <span>
            조명 색온도
            <span>{temperatureLabel}</span>
          </span>
          <input
            type="range"
            aria-label="조명 색온도"
            aria-valuetext={temperatureLabel}
            min={temperatureRange.min}
            max={temperatureRange.max}
            step={temperatureRange.step}
            value={kelvin ?? temperatureRange.neutral}
            onChange={(e) =>
              onChange({ ...values, colorTemperature: e.target.valueAsNumber })
            }
          />
          <small>낮추면 따뜻한 빛이 되고 높이면 차가운 빛이 돼요.</small>
        </label>
        <button
          type="button"
          className="shot-button"
          disabled={!settings.lighting}
          onClick={() => onChange()}
        >
          조명 초기화
        </button>
      </div>
    </details>
  )
}
