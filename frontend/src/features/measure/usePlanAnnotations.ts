import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react"
import { formatLength, type LengthUnit } from "@/features/settings/units"
import type { Point2, Wall } from "@/features/studio/types"
import {
  distance,
  snapMeasurement,
  type Guide,
  type Measurement,
} from "./snapping"

type Drag =
  | { kind: "guide"; axis: Guide["axis"]; pointerId: number }
  | {
      kind: "measurement"
      measurement: Measurement
      end: "start" | "end"
      pointerId: number
    }

export function usePlanAnnotationSession() {
  const [guides, setGuides] = useState<Guide[]>([])
  const [guidesVisible, setGuidesVisible] = useState(true)
  const [measurements, setMeasurements] = useState<Measurement[]>([])
  const [showDimensions, setShowDimensions] = useState(false)
  const nextId = useRef(0)
  return {
    guides,
    setGuides,
    guidesVisible,
    setGuidesVisible,
    measurements,
    setMeasurements,
    showDimensions,
    setShowDimensions,
    nextId,
  }
}

export type PlanAnnotationSession = ReturnType<typeof usePlanAnnotationSession>

export function usePlanAnnotations({
  enabled,
  session,
  pointForEvent,
  walls,
  origin,
  scale,
  unit,
}: {
  enabled: boolean
  session: PlanAnnotationSession
  pointForEvent: (event: PointerEvent) => Point2 | null
  walls: Wall[]
  origin: Point2
  scale: number
  unit: LengthUnit
}) {
  const {
    guides,
    setGuides,
    guidesVisible,
    setGuidesVisible,
    measurements,
    setMeasurements,
    nextId,
  } = session
  const [guideAxis, setGuideAxis] = useState<Guide["axis"]>("x")
  const [guidePreview, setGuidePreview] = useState<Guide | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [start, setStart] = useState<Point2 | null>(null)
  const [cursor, setCursor] = useState<Point2 | null>(null)
  const [measurementPreview, setMeasurementPreview] =
    useState<Measurement | null>(null)
  const [announcement, setAnnouncement] = useState("")
  const drag = useRef<(Drag & { surface: SVGSVGElement }) | null>(null)
  const cancelDrag = useCallback((event?: PointerEvent) => {
    const current = drag.current
    if (!current || (event && current.pointerId !== event.pointerId))
      return false
    drag.current = null
    setGuidePreview(null)
    setMeasurementPreview(null)
    if (current.surface.hasPointerCapture(current.pointerId)) {
      current.surface.releasePointerCapture(current.pointerId)
    }
    return true
  }, [])

  useEffect(
    function cancelInactiveAnnotationGesture() {
      const onBlur = () => cancelDrag()
      window.addEventListener("blur", onBlur)
      return () => {
        window.removeEventListener("blur", onBlur)
        cancelDrag()
      }
    },
    [enabled, cancelDrag]
  )

  const eligible = (event: PointerEvent) =>
    enabled && event.isPrimary && event.button === 0
  const pointInWorld = ([x, z]: Point2): Point2 => [
    x + origin[0],
    z + origin[1],
  ]

  function measurePoint(event: PointerEvent, anchor?: Point2) {
    const point = pointForEvent(event)
    if (!point) return null
    return snapMeasurement(
      point,
      walls.map(({ a, b }) => ({ a: pointInWorld(a), b: pointInWorld(b) })),
      Math.min(0.25, 10 / scale),
      event.shiftKey ? anchor : undefined
    )
  }

  function guideAt(event: PointerEvent, axis: Guide["axis"]) {
    const point = pointForEvent(event)
    return (
      point && { axis, at: Math.round(point[axis === "x" ? 0 : 1] * 10) / 10 }
    )
  }

  function addGuide(guide: Guide) {
    setGuidesVisible(true)
    setGuides((previous) => {
      if (
        previous.some(({ axis, at }) => axis === guide.axis && at === guide.at)
      )
        return previous
      return [...previous, guide]
    })
  }

  function selectMeasurement(id: number | null) {
    setSelected(id)
    cancelPoint()
  }

  function mark(tool: "measure" | "guide", event: PointerEvent) {
    if (!eligible(event)) return
    if (tool === "guide") {
      const guide = guideAt(event, guideAxis)
      if (guide) addGuide(guide)
      return
    }
    const point = measurePoint(event, start ?? undefined)
    if (!point) return
    if (!start) {
      setStart(point)
      setCursor(point)
      setSelected(null)
      setAnnouncement("시작점을 선택했어요. 끝점을 선택해 주세요.")
      return
    }
    if (distance(start, point) === 0) return
    const measurement = { id: ++nextId.current, start, end: point }
    setMeasurements((previous) => [...previous, measurement])
    selectMeasurement(measurement.id)
    announceMeasurement(measurement)
  }

  function announceMeasurement(measurement: Measurement) {
    setAnnouncement(
      `측정 ${measurement.id} · ${formatLength(distance(measurement.start, measurement.end), unit)}`
    )
  }

  function capture(event: PointerEvent<SVGElement>, next: Drag) {
    if (!eligible(event) || drag.current) return false
    const svg = event.currentTarget.ownerSVGElement
    if (!svg) return false
    event.stopPropagation()
    event.preventDefault()
    drag.current = { ...next, surface: svg }
    svg.setPointerCapture(event.pointerId)
    return true
  }

  function beginGuide(event: PointerEvent<SVGElement>, axis: Guide["axis"]) {
    if (capture(event, { kind: "guide", axis, pointerId: event.pointerId })) {
      setGuidePreview(guideAt(event, axis))
    }
  }

  function beginMeasurementEdit(
    event: PointerEvent<SVGElement>,
    measurement: Measurement,
    end: "start" | "end"
  ) {
    capture(event, {
      kind: "measurement",
      measurement,
      end,
      pointerId: event.pointerId,
    })
  }

  function move(event: PointerEvent, measuring: boolean) {
    if (!enabled) return
    const current = drag.current
    if (current && current.pointerId !== event.pointerId) return
    if (current?.kind === "guide") setGuidePreview(guideAt(event, current.axis))
    else if (current?.kind === "measurement")
      setMeasurementPreview(editedMeasurement(event, current))
    else if (measuring && start) setCursor(measurePoint(event, start))
  }

  function editedMeasurement(
    event: PointerEvent,
    current: Extract<Drag, { kind: "measurement" }>
  ) {
    const opposite =
      current.measurement[current.end === "start" ? "end" : "start"]
    const point = measurePoint(event, opposite)
    if (!point || distance(point, opposite) === 0) return null
    return { ...current.measurement, [current.end]: point }
  }

  function end(event: PointerEvent) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    if (enabled && current.kind === "guide") {
      const guide = guideAt(event, current.axis)
      if (guide) addGuide(guide)
    } else if (enabled && current.kind === "measurement") {
      const next = editedMeasurement(event, current)
      if (next) {
        setMeasurements((previous) =>
          previous.map((item) => (item.id === next.id ? next : item))
        )
        announceMeasurement(next)
      }
    }
    cancelDrag()
  }

  function removeMeasurement(id: number) {
    setMeasurements((previous) => previous.filter((item) => item.id !== id))
    setSelected((current) => (current === id ? null : current))
    setAnnouncement(`측정 ${id} 삭제`)
  }

  function cancelPoint() {
    setStart(null)
    setCursor(null)
  }

  function clearGuides() {
    setGuides([])
  }

  function reset() {
    cancelDrag()
    cancelPoint()
    clearGuides()
    setSelected(null)
    setMeasurements([])
    setAnnouncement("")
  }

  return {
    guides: guidesVisible ? guides : [],
    hasGuides: guides.length > 0,
    guidesVisible,
    setGuidesVisible,
    guideAxis,
    setGuideAxis,
    guidePreview,
    measurements,
    measurementPreview,
    selected,
    pending: start && cursor ? { start, end: cursor } : null,
    selectMeasurement,
    removeMeasurement,
    clearGuides,
    announcement,
    mark,
    move,
    end,
    cancelDrag,
    cancelPoint,
    beginGuide,
    beginMeasurementEdit,
    reset,
  }
}
