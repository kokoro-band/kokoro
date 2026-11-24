import { IconCheckmarkFatFill } from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Checkbox, Field } from "@seed-design/react"
import { useState } from "react"
import { Slider } from "seed-design/ui/slider"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import {
  lightingPresets,
  presetLabels,
  type LightingPreset,
  type RenderSettings,
} from "./render-math"

type NumericControl = {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
}

export function RenderNumber({
  label,
  unit,
  value,
  min,
  max,
  step,
  onChange,
}: NumericControl & { unit: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <TextField
      label={label}
      size="medium"
      suffix={unit}
      value={draft ?? String(value)}
      onValueChange={({ value: text }) => {
        setDraft(text)
        const number = Number(text)
        if (text.trim() && number >= min && number <= max) onChange(number)
      }}
    >
      <TextFieldInput
        aria-label={label}
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        onBlur={() => {
          const number = Number(draft)
          const outside = number < min || number > max
          if (draft?.trim() && Number.isFinite(number) && outside)
            onChange(Math.max(min, Math.min(max, number)))
          setDraft(null)
        }}
      />
    </TextField>
  )
}

export function RenderRange({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
}: NumericControl & { display?: string }) {
  return (
    <Slider
      label={display === undefined ? undefined : label}
      indicator={display}
      min={min}
      max={max}
      step={step}
      values={[value]}
      getAriaLabel={() => label}
      getAriaValuetext={display === undefined ? undefined : () => display}
      hideValueIndicator
      onValuesChange={([next]) => onChange(next)}
    />
  )
}

export function RenderToggle({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (value: boolean) => void
}) {
  return (
    <Field.Root>
      <Checkbox.Root
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onChange(value === true)}
      >
        <Checkbox.HiddenInput aria-label={label} />
        <Checkbox.Control>
          <Checkbox.Indicator checked={<IconCheckmarkFatFill />} />
        </Checkbox.Control>
        <Checkbox.Label>{label}</Checkbox.Label>
      </Checkbox.Root>
    </Field.Root>
  )
}

export function RenderLighting({
  part,
  settings,
  onPreset,
  onSun,
  onEnvironment,
}: {
  part: "presets" | "details"
  settings: RenderSettings
  onPreset: (preset: LightingPreset) => void
  onSun: (patch: Partial<RenderSettings["sun"]>) => void
  onEnvironment: (patch: Partial<RenderSettings["environment"]>) => void
}) {
  const { sun, environment } = settings
  const hours = String(Math.floor(sun.hour)).padStart(2, "0")
  const minutes = String(Math.round((sun.hour % 1) * 60)).padStart(2, "0")
  if (part === "presets")
    return (
      <fieldset className="render-section">
        <legend>조명</legend>
        <div className="render-segments render-segments-grid">
          {lightingPresets.map((preset) => (
            <ActionButton
              key={preset}
              size="small"
              variant={
                settings.preset === preset ? "neutralSolid" : "neutralWeak"
              }
              aria-pressed={settings.preset === preset}
              onClick={() => onPreset(preset)}
            >
              {presetLabels[preset]}
            </ActionButton>
          ))}
        </div>
      </fieldset>
    )
  return (
    <>
      <fieldset className="render-section">
        <legend>햇빛</legend>
        <RenderRange
          label="월"
          min={1}
          max={12}
          step={1}
          value={sun.month}
          display={`${sun.month}월`}
          onChange={(month) => onSun({ month })}
        />
        <RenderRange
          label="시간"
          min={0}
          max={24}
          step={0.25}
          value={sun.hour}
          display={`${hours}:${minutes}`}
          onChange={(hour) => onSun({ hour })}
        />
        <RenderRange
          label="햇빛 강도"
          min={0}
          max={2}
          step={0.05}
          value={sun.intensity}
          display={sun.intensity.toFixed(2)}
          onChange={(intensity) => onSun({ intensity })}
        />
      </fieldset>
      <fieldset className="render-section">
        <legend>환경</legend>
        <RenderRange
          label="색온도"
          min={2000}
          max={10000}
          step={100}
          value={environment.temperature}
          display={`${environment.temperature} K`}
          onChange={(temperature) => onEnvironment({ temperature })}
        />
        <RenderRange
          label="환경 강도"
          min={0}
          max={2}
          step={0.05}
          value={environment.intensity}
          display={environment.intensity.toFixed(2)}
          onChange={(intensity) => onEnvironment({ intensity })}
        />
        <RenderRange
          label="수평 회전"
          min={0}
          max={360}
          step={1}
          value={environment.rotation}
          display={`${environment.rotation}°`}
          onChange={(rotation) => onEnvironment({ rotation })}
        />
      </fieldset>
    </>
  )
}
