import { SlidersHorizontal } from "lucide-react"
import {
  defaultWalkLens,
  maxWalkFov,
  minEyeHeightCm,
  minWalkFov,
  type WalkLens,
} from "../../editing/camera-math"

export function WalkCameraSettings({
  lens,
  maxHeightCm,
  onChange,
}: {
  lens: WalkLens
  maxHeightCm: number
  onChange: (lens: WalkLens) => void
}) {
  const heightCm = Math.min(lens.heightCm, maxHeightCm)
  return (
    <details
      className="walk-camera-settings"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !event.currentTarget.open) return
        event.stopPropagation()
        event.currentTarget.open = false
        event.currentTarget.querySelector("summary")?.focus()
      }}
    >
      <summary role="button" aria-label="눈높이 카메라 설정">
        <SlidersHorizontal size={16} aria-hidden="true" />
        구도
      </summary>
      <div className="walk-camera-panel">
        <label>
          <span>카메라 높이</span>
          <output>{heightCm} cm</output>
          <input
            type="range"
            aria-label="카메라 높이"
            aria-valuetext={`${heightCm} cm`}
            min={minEyeHeightCm}
            max={maxHeightCm}
            value={heightCm}
            onChange={(event) =>
              onChange({ ...lens, heightCm: event.currentTarget.valueAsNumber })
            }
          />
        </label>
        <label>
          <span>수직 시야각</span>
          <output>{lens.fov}°</output>
          <input
            type="range"
            aria-label="수직 시야각"
            aria-valuetext={`${lens.fov}도`}
            min={minWalkFov}
            max={maxWalkFov}
            value={lens.fov}
            onChange={(event) =>
              onChange({ ...lens, fov: event.currentTarget.valueAsNumber })
            }
          />
        </label>
        <button type="button" onClick={() => onChange(defaultWalkLens)}>
          기본값 복원
        </button>
      </div>
    </details>
  )
}
