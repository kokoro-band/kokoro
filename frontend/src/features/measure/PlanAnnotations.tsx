import type { PointerEvent } from "react"
import { ActionButton, Icon } from "@seed-design/react"
import { IconXmarkLine } from "@karrotmarket/react-monochrome-icon"
import { Type } from "@/components/kokoro/Type"
import { formatLength, type LengthUnit } from "@/features/settings/units"
import type { RoomRect } from "@/features/studio/room-builder"
import type { Point2, RoomModel } from "@/features/studio/types"
import { exteriorEdges } from "./plan-geometry"
import { distance } from "./snapping"
import type { usePlanAnnotations } from "./usePlanAnnotations"

type Annotations = ReturnType<typeof usePlanAnnotations>

type Frame = { left: number; top: number; width: number; height: number }

function Dimension({
  start: [x, z],
  end: [endX, endZ],
  unit,
  scale,
  rotateLabel = false,
  className,
  onSelect,
}: {
  start: Point2
  end: Point2
  unit: LengthUnit
  scale: number
  rotateLabel?: boolean
  className?: string
  onSelect?: (event: PointerEvent<SVGTextElement>) => void
}) {
  const length = Math.hypot(endX - x, endZ - z)
  if (!length) return null
  const tickX = ((z - endZ) / length) * (4 / scale)
  const tickZ = ((endX - x) / length) * (4 / scale)
  const centerX = (x + endX) / 2
  const centerZ = (z + endZ) / 2
  return (
    <>
      <line x1={x} y1={z} x2={endX} y2={endZ} />
      <line x1={x - tickX} y1={z - tickZ} x2={x + tickX} y2={z + tickZ} />
      <line
        x1={endX - tickX}
        y1={endZ - tickZ}
        x2={endX + tickX}
        y2={endZ + tickZ}
      />
      <text
        className={className}
        onPointerDown={onSelect}
        x={centerX}
        y={centerZ}
        dy={-5 / scale}
        fontSize={12 / scale}
        strokeWidth={3 / scale}
        transform={
          rotateLabel && x === endX
            ? `rotate(-90 ${centerX} ${centerZ})`
            : undefined
        }
      >
        {formatLength(length, unit)}
      </text>
    </>
  )
}

export function AutoDimensions({
  model,
  rooms,
  origin,
  unit,
  scale,
}: {
  model: RoomModel
  rooms: RoomRect[]
  origin: Point2
  unit: LengthUnit
  scale: number
}) {
  return (
    <g className="plan-auto-dimensions">
      <g transform={`translate(${origin[0]} ${origin[1]})`}>
        {exteriorEdges(model).map(({ a, b, normal: [nx, nz] }, index) => {
          const offset = Math.min(0.35, 18 / scale)
          return (
            <g key={index}>
              <Dimension
                start={[a[0] + nx * offset, a[1] + nz * offset]}
                end={[b[0] + nx * offset, b[1] + nz * offset]}
                unit={unit}
                scale={scale}
                rotateLabel
                className="plan-wall-dimension"
              />
            </g>
          )
        })}
      </g>
      {rooms.map(({ id, x, z, width, depth }) => {
        const inset = Math.min(width / 4, depth / 4, 0.45)
        return (
          <g key={id}>
            <Dimension
              start={[x, z + inset]}
              end={[x + width, z + inset]}
              unit={unit}
              scale={scale}
              className="plan-room-dimension"
            />
            <Dimension
              start={[x + inset, z]}
              end={[x + inset, z + depth]}
              unit={unit}
              scale={scale}
              rotateLabel
              className="plan-room-dimension"
            />
          </g>
        )
      })}
    </g>
  )
}

function ticks(min: number, span: number, scale: number) {
  const step = Math.max(1, Math.ceil(28 / scale))
  const first = Math.ceil(min / step) * step
  return Array.from(
    { length: Math.floor((min + span - first) / step) + 1 },
    (_, i) => first + i * step
  )
}

export function PlanRulers({
  frame: { left, top, width, height },
  annotations,
  scale,
}: {
  frame: Frame
  annotations: Annotations
  scale: number
}) {
  const rail = Math.min(0.4, 14 / scale)
  const tick = Math.min(rail / 2, 5 / scale)
  return (
    <g className="plan-rulers" aria-hidden="true">
      <rect
        x={left}
        y={top}
        width={width}
        height={rail}
        onPointerDown={(event) => annotations.beginGuide(event, "z")}
      />
      <rect
        x={left}
        y={top + rail}
        width={rail}
        height={Math.max(0, height - rail)}
        onPointerDown={(event) => annotations.beginGuide(event, "x")}
      />
      {ticks(left + rail, Math.max(0, width - rail), scale).map((x) => (
        <line key={x} x1={x} y1={top + rail - tick} x2={x} y2={top + rail} />
      ))}
      {ticks(top + rail, Math.max(0, height - rail), scale).map((z) => (
        <line key={z} x1={left + rail - tick} y1={z} x2={left + rail} y2={z} />
      ))}
    </g>
  )
}

export function PlanAnnotations({
  frame: { left, top, width, height },
  annotations,
  measuring,
  unit,
  scale,
}: {
  frame: Frame
  annotations: Annotations
  measuring: boolean
  unit: LengthUnit
  scale: number
}) {
  const guides = annotations.guidePreview
    ? [...annotations.guides, annotations.guidePreview]
    : annotations.guides
  return (
    <>
      <g aria-hidden="true">
        {guides.map(({ axis, at }, index) => (
          <line
            className="plan-guide"
            key={index}
            x1={axis === "x" ? at : left}
            x2={axis === "x" ? at : left + width}
            y1={axis === "z" ? at : top}
            y2={axis === "z" ? at : top + height}
          />
        ))}
      </g>
      {annotations.measurements.map((saved) => {
        const item =
          annotations.measurementPreview?.id === saved.id
            ? annotations.measurementPreview
            : saved
        const selected = item.id === annotations.selected
        return (
          <g
            key={item.id}
            className="plan-measurement"
            data-selected={selected}
          >
            <Dimension
              {...item}
              unit={unit}
              scale={scale}
              className="plan-measurement-label"
              onSelect={(event) => {
                if (!measuring || annotations.pending) return
                event.stopPropagation()
                annotations.selectMeasurement(item.id)
              }}
            />
            {selected &&
              measuring &&
              (["start", "end"] as const).map((end) => (
                <circle
                  key={end}
                  className="plan-measurement-handle"
                  cx={item[end][0]}
                  cy={item[end][1]}
                  r={7 / scale}
                  onPointerDown={(event) =>
                    annotations.beginMeasurementEdit(event, saved, end)
                  }
                />
              ))}
          </g>
        )
      })}
      {measuring && annotations.pending && (
        <g className="plan-measure-preview" aria-hidden="true">
          <circle
            cx={annotations.pending.start[0]}
            cy={annotations.pending.start[1]}
            r={3 / scale}
          />
          <Dimension {...annotations.pending} unit={unit} scale={scale} />
        </g>
      )}
    </>
  )
}

export function MeasurementList({
  annotations,
  unit,
}: {
  annotations: Annotations
  unit: LengthUnit
}) {
  if (!annotations.measurements.length) return null
  return (
    <section
      className="inspector-section"
      aria-labelledby="plan-measurements-title"
    >
      <Type variant="heading" as="h2" id="plan-measurements-title">
        측정 결과
      </Type>
      <ul className="plan-measurement-list">
        {annotations.measurements.map(({ id, start, end }) => (
          <li key={id}>
            <ActionButton
              variant="ghost"
              size="small"
              aria-pressed={annotations.selected === id}
              onClick={() => annotations.selectMeasurement(id)}
            >
              측정 {id} · {formatLength(distance(start, end), unit)}
            </ActionButton>
            <ActionButton
              variant="ghost"
              size="small"
              layout="iconOnly"
              aria-label={`측정 ${id} 삭제`}
              onClick={() => annotations.removeMeasurement(id)}
            >
              <Icon svg={<IconXmarkLine />} size="x4" />
            </ActionButton>
          </li>
        ))}
      </ul>
    </section>
  )
}
