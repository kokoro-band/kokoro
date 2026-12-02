import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react"
import {
  IconArrowUturnLeftLine,
  IconArrowUturnRightLine,
  IconChevronDownLine,
  IconCrosshairLine,
  IconRectangleSplitedLineVerticalLine,
  IconEraserHorizlineLine,
  IconGridLine,
  IconHandPointUpLine,
  IconPictureLine,
  IconPlusLine,
  IconScissorsLine,
  IconTrashcanLine,
  IconWindow4HouseLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon, PrefixIcon } from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import {
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuRoot,
  MenuTrigger,
} from "seed-design/ui/menu"
import { ResultSection } from "seed-design/ui/result-section"
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectRoot,
  SelectTrigger,
} from "seed-design/ui/select"
import { TextField, TextFieldInput } from "seed-design/ui/text-field"

import { SnackbarAvoidOverlap } from "seed-design/ui/snackbar"
import { ToolbarChoice } from "@/components/kokoro/ToolbarChoice"
import { Type } from "@/components/kokoro/Type"
import {
  type PlanOrientation,
  type PlanPoseTransform,
} from "@/features/home/plan-transform"
import {
  AutoDimensions,
  MeasurementList,
  PlanAnnotations,
  PlanRulers,
} from "@/features/measure/PlanAnnotations"
import { QuantityList } from "@/features/measure/QuantityList"
import { roomQuantities } from "@/features/measure/plan-geometry"
import {
  usePlanAnnotations,
  usePlanAnnotationSession,
  type PlanAnnotationSession,
} from "@/features/measure/usePlanAnnotations"
import { useLengthUnit } from "@/features/settings/preferences"
import { formatDimensions, formatLength } from "@/features/studio/format"
import { useEditorHistory } from "@/features/studio/hooks/useEditorHistory"
import { useShortcut } from "@/features/studio/hooks/useShortcut"
import {
  addOpening,
  addRoom,
  clampArea,
  createDraft,
  draftAreaPyeong,
  round,
  draftFromModel,
  fitToArea,
  hasOverlap,
  isConnected,
  labelPoint,
  mergeRooms,
  minRoomSize,
  moveRoom,
  nextRoomName,
  removeOpening,
  removeRoom,
  renameRoom,
  roomsAcrossWall,
  roomPolygon,
  setNotch,
  splitRoom,
  splitSpan,
  type Corner,
  type RoomDraft,
  type RoomRect,
} from "@/features/studio/room-builder"
import { shortcutText, type ShortcutId } from "@/features/studio/shortcuts"
import type { Opening, Point2, RoomModel, Wall } from "@/features/studio/types"

import { MeterField } from "./MeterField"
import { PlanImport } from "./PlanImport"
import { useStructureDrag } from "../hooks/useStructureDrag"
import { usePlanScale } from "../hooks/usePlanScale"
import {
  adjustOpening,
  alongWall,
  draftOrigin,
  maxRoomSize,
  minOpeningWidth,
  openingLimits,
  resizeStructure,
  structureModel,
  transformStructure,
  wallLength,
  type OpeningHandle,
  type ResizeHandle,
  type StructureState,
} from "../structure-editing"

type Tool = "select" | "split" | "erase" | "opening" | "measure" | "guide"

type OpeningType = Opening["type"]

type Axis = "vertical" | "horizontal"

const padding = 0.9
const minFrame = 4
const defaultAreaPyeong = 20

const tools: {
  id: Tool
  label: string
  hint: string
  icon: ReactNode
  shortcut?: ShortcutId
}[] = [
  {
    id: "select",
    shortcut: "toolSelect",
    icon: <IconHandPointUpLine />,
    label: "이동",
    hint: "방 안을 끌면 이동하고 가장자리 점을 끌면 크기가 바뀌어요. 문과 창도 끌어서 조절해 보세요.",
  },
  {
    id: "split",
    shortcut: "toolSplit",
    icon: <IconScissorsLine />,
    label: "나누기",
    hint: "방 안을 누르면 그 자리에 벽이 생기면서 두 방으로 나뉘어요.",
  },
  {
    id: "erase",
    shortcut: "toolErase",
    icon: <IconEraserHorizlineLine />,
    label: "합치기",
    hint: "방 사이의 벽을 누르면 두 방이 하나로 합쳐져요.",
  },
  {
    id: "opening",
    shortcut: "toolOpening",
    icon: <IconWindow4HouseLine />,
    label: "문·창",
    hint: "벽을 누르면 문이나 창이 생겨요. 문과 창은 끌어서 옮기고 양 끝으로 폭을 조절해요.",
  },
  {
    id: "measure",
    shortcut: "toolMeasure",
    icon: <IconCrosshairLine />,
    label: "측정",
    hint: "두 점을 눌러 길이를 재요. Shift를 누르면 가로나 세로로 고정돼요.",
  },
  {
    id: "guide",
    icon: <IconRectangleSplitedLineVerticalLine />,
    label: "가이드선",
    hint: "방향을 고르고 도면을 누르거나, 눈금자에서 가이드선을 끌어오세요.",
  },
]

const corners: { id: Corner; label: string }[] = [
  { id: "nw", label: "왼쪽 위" },
  { id: "ne", label: "오른쪽 위" },
  { id: "se", label: "오른쪽 아래" },
  { id: "sw", label: "왼쪽 아래" },
]

function round1(value: number) {
  return Math.round(value * 10) / 10
}

function openingShape(wall: Wall, opening: Opening) {
  const length = wallLength(wall) || 1
  const dx = (wall.b[0] - wall.a[0]) / length
  const dz = (wall.b[1] - wall.a[1]) / length
  const width = opening.to - opening.from
  const start = {
    x: wall.a[0] + dx * opening.from,
    z: wall.a[1] + dz * opening.from,
  }
  const end = { x: wall.a[0] + dx * opening.to, z: wall.a[1] + dz * opening.to }
  const leaf = { x: start.x - dz * width, z: start.z + dx * width }
  return { start, end, leaf, width }
}

function frameFor(areaPyeong: number) {
  const rect = createDraft(clampArea(areaPyeong)).rooms[0]
  return { width: rect.width, depth: rect.depth }
}

function roomAt(rooms: RoomRect[], x: number, z: number) {
  return rooms.find(
    (room) =>
      x >= room.x &&
      x <= room.x + room.width &&
      z >= room.z &&
      z <= room.z + room.depth
  )
}

function notchHandle(room: RoomRect) {
  const notch = room.notch
  if (!notch) return { x: room.x, z: room.z }
  const x =
    notch.corner === "ne" || notch.corner === "se"
      ? room.x + room.width - notch.width
      : room.x + notch.width
  const z =
    notch.corner === "se" || notch.corner === "sw"
      ? room.z + room.depth - notch.depth
      : room.z + notch.depth
  return { x, z }
}

function notchFromPoint(room: RoomRect, corner: Corner, x: number, z: number) {
  const width =
    corner === "ne" || corner === "se" ? room.x + room.width - x : x - room.x
  const depth =
    corner === "se" || corner === "sw" ? room.z + room.depth - z : z - room.z
  return { corner, width, depth }
}

export function StructureWorkspace({
  draftKey,
  ...props
}: Omit<ComponentProps<typeof StructureView>, "annotationSession"> & {
  draftKey: string
}) {
  const annotationSession = usePlanAnnotationSession()
  return (
    <StructureView
      key={draftKey}
      annotationSession={annotationSession}
      {...props}
    />
  )
}

export function StructureView({
  room,
  wallHeight,
  active,
  saving,
  onApply,
  onDirtyChange,
  onDraftChange,
  annotationSession,
}: {
  annotationSession?: PlanAnnotationSession
  room?: RoomModel
  /** Height a blank structure starts at: the selected floor's height. */
  wallHeight?: number
  active: boolean
  saving: boolean
  onApply: (room: RoomModel, poses?: readonly PlanPoseTransform[]) => void
  onDirtyChange: (dirty: boolean) => void
  onDraftChange?: (
    room: RoomModel | null,
    poses?: readonly PlanPoseTransform[]
  ) => void
}) {
  const unit = useLengthUnit()
  const length = (value: number) => formatLength(value, unit)
  const [initial] = useState<StructureState>(() => ({
    draft: room
      ? draftFromModel(room)
      : createDraft(defaultAreaPyeong, undefined, wallHeight),
    openings: room?.openings ?? [],
    geometry: room?.rooms.length ? room : undefined,
  }))
  const history = useEditorHistory<StructureState>(() => initial)
  const gesture = useStructureDrag(
    active && !saving,
    history.present,
    (next) => history.set(() => next),
    true
  )
  const state = gesture.preview?.state ?? history.present
  const { draft } = state
  const { poses } = history.present
  const [selectedWallId, setSelectedWallId] = useState<string | null>(null)
  const localAnnotations = usePlanAnnotationSession()
  const session = annotationSession ?? localAnnotations
  const { showDimensions, setShowDimensions } = session
  const [selectedOpeningId, setSelectedOpeningId] = useState<string | null>(
    null
  )
  const [focusedRoomId, setFocusedRoomId] = useState<string | null>(null)

  const [selectedId, setSelectedId] = useState<string | null>(
    draft.rooms[0]?.id ?? null
  )
  const [tool, setTool] = useState<Tool>("select")
  const [axis, setAxis] = useState<Axis>("vertical")
  const [openingType, setOpeningType] = useState<OpeningType>("door")
  const [preview, setPreview] = useState<{
    id: string
    x: number
    z: number
  } | null>(null)
  const [importMode, setImportMode] = useState<"file" | "public" | null>(null)
  const [choosingStart, setChoosingStart] = useState(!room)
  const [areaInput, setAreaInput] = useState(
    room?.source?.areaPyeong ??
      (room ? draftAreaPyeong(draftFromModel(room)) : defaultAreaPyeong)
  )
  const surfaceRef = useRef<SVGSVGElement>(null)

  const committed = history.present
  const committedModel = useMemo(() => structureModel(committed), [committed])
  const model = useMemo(
    () => (state === committed ? committedModel : structureModel(state)),
    [state, committed, committedModel]
  )
  const initialSignature = useMemo(
    () => JSON.stringify(structureModel(initial)),
    [initial]
  )
  const dirty =
    !room ||
    Boolean(poses?.length) ||
    JSON.stringify(committedModel) !== initialSignature
  const roomToSave = useMemo(
    () => ({
      ...committedModel,
      rooms: committedModel.rooms.map(({ name, polygon }, index) => {
        const source = committed.draft.rooms[index]?.finishSourceIndex
        const label = source === undefined ? undefined : room?.rooms[source]
        return {
          name,
          polygon,
          ...(label?.floorFinish && { floorFinish: label.floorFinish }),
          ...(label?.wallFinish && { wallFinish: label.wallFinish }),
        }
      }),
    }),
    [committed.draft.rooms, committedModel, room]
  )
  const selected = draft.rooms.find((item) => item.id === selectedId)
  const selectedOpening = model.openings.find(
    (item) => item.id === selectedOpeningId
  )
  const selectedWall = model.walls.find(
    (wall) => wall.id === (selectedOpening?.wallId ?? selectedWallId)
  )
  const roomIndex = draft.rooms.findIndex((item) => item.id === selectedId)
  const roomStats = roomIndex >= 0 ? roomQuantities(model, roomIndex) : null
  const limits = selectedOpening
    ? openingLimits(model, selectedOpening.id)
    : null
  const origin = draftOrigin(draft)
  const connected = isConnected(draft)
  const overlapping = hasOverlap(draft)
  const validStructure = Boolean(state.geometry) || (connected && !overlapping)
  const currentArea = draftAreaPyeong(draft)
  const targetArea = clampArea(areaInput)
  const offTarget = Math.abs(currentArea - targetArea) >= 0.3
  const activeTool = tools.find((item) => item.id === tool) ?? tools[0]
  const view = {
    width: Math.max(frameFor(areaInput).width, model.bounds.width, minFrame),
    depth: Math.max(frameFor(areaInput).depth, model.bounds.depth, minFrame),
  }
  const viewBox =
    gesture.preview?.viewBox ??
    `${origin[0] - padding} ${origin[1] - padding} ${view.width + padding * 2} ${view.depth + padding * 2}`
  const planScale = usePlanScale(surfaceRef, viewBox)

  const [left, top, width, height] = viewBox.split(" ").map(Number)
  const frame = { left, top, width, height }
  const editing = active && !choosingStart && !gesture.dragging && !saving
  const annotations = usePlanAnnotations({
    enabled: editing,
    session,
    pointForEvent: (event) => {
      const point = pointerToPlan(event)
      return point && [point.x, point.z]
    },
    walls: model.walls,
    origin,
    scale: planScale,
    unit,
  })
  const canApply = validStructure && dirty && !saving && !gesture.dragging

  useEffect(
    function reportStructureDirty() {
      onDirtyChange(dirty && !choosingStart)
      onDraftChange?.(dirty && !choosingStart ? roomToSave : null, poses)
    },
    [dirty, choosingStart, roomToSave, poses, onDirtyChange, onDraftChange]
  )

  function apply() {
    if (canApply) onApply(roomToSave, poses)
  }

  function selectTool(next: Tool) {
    annotations.cancelPoint()
    annotations.cancelDrag()
    setPreview(null)
    setTool(next)
  }

  function addNextRoom() {
    editDraft((current) => addRoom(current, nextRoomName(current)))
  }

  function deleteSelectedRoom() {
    if (!selected) return
    editDraft((current) => removeRoom(current, selected.id))
    setSelectedId(null)
  }

  function editDraft(updater: (current: RoomDraft) => RoomDraft, tag?: string) {
    history.set((current) => {
      const draft = updater(current.draft)
      return draft === current.draft
        ? current
        : { ...current, draft, geometry: tag ? current.geometry : undefined }
    }, tag)
  }

  useShortcut("undo", history.undo, { enabled: editing })
  useShortcut("redo", history.redo, { enabled: editing })
  useShortcut("save", apply, { enabled: active })
  useShortcut("toolSelect", () => selectTool("select"), { enabled: editing })
  useShortcut("toolSplit", () => selectTool("split"), { enabled: editing })
  useShortcut("toolErase", () => selectTool("erase"), { enabled: editing })
  useShortcut("toolOpening", () => selectTool("opening"), { enabled: editing })
  useShortcut("toolMeasure", () => selectTool("measure"), { enabled: editing })
  useShortcut(
    "toolOption",
    () => {
      if (tool === "split")
        setAxis((current) =>
          current === "vertical" ? "horizontal" : "vertical"
        )
      else setOpeningType((current) => (current === "door" ? "window" : "door"))
    },
    { enabled: editing && (tool === "split" || tool === "opening") }
  )
  useShortcut("addRoom", addNextRoom, { enabled: editing })
  useShortcut(
    "deleteRoom",
    () => {
      if (annotations.selected !== null)
        annotations.removeMeasurement(annotations.selected)
      else deleteSelectedRoom()
    },
    {
      enabled:
        editing &&
        (annotations.selected !== null ||
          (tool !== "measure" && Boolean(selected) && draft.rooms.length > 1)),
    }
  )
  useShortcut(
    "structureEscape",
    () => {
      if (annotations.cancelDrag()) return
      if (gesture.dragging) gesture.cancel()
      else if (annotations.pending) annotations.cancelPoint()
      else if (annotations.selected !== null)
        annotations.selectMeasurement(null)
      else if (selectedOpeningId) setSelectedOpeningId(null)
      else if (selectedWallId) setSelectedWallId(null)
      else if (tool !== "select") selectTool("select")
      else setSelectedId(null)
    },
    { enabled: active && !choosingStart }
  )

  function editOpenings(updater: (current: RoomModel) => RoomModel) {
    history.set((current) => {
      const model = structureModel(current)
      const next = updater(model)
      return next.openings === model.openings
        ? current
        : { ...current, openings: next.openings }
    })
  }

  function reorient(orientation: PlanOrientation) {
    if (!editing || !validStructure) return
    history.set((current) => transformStructure(current, orientation))
  }

  function selectWall(id: string) {
    annotations.selectMeasurement(null)
    setSelectedWallId(id)
    setSelectedId(null)
    setSelectedOpeningId(null)
  }

  function selectRoom(id: string) {
    annotations.selectMeasurement(null)
    setSelectedId(id)
    setSelectedOpeningId(null)
    setSelectedWallId(null)
  }

  function selectOpening(id: string) {
    annotations.selectMeasurement(null)
    setSelectedOpeningId(id)
    setSelectedId(null)
    setSelectedWallId(null)
  }

  function pointerToPlan(event: React.PointerEvent) {
    const surface = surfaceRef.current
    if (!surface) return null
    const point = surface.createSVGPoint()
    point.x = event.clientX
    point.y = event.clientY
    const matrix = surface.getScreenCTM()
    if (!matrix) return null
    const local = point.matrixTransform(matrix.inverse())
    return { x: local.x, z: local.y }
  }

  function splitAt(id: string, x: number, z: number) {
    editDraft((current) =>
      splitRoom(
        current,
        id,
        axis,
        axis === "vertical" ? x : z,
        nextRoomName(current)
      )
    )
    setPreview(null)
  }

  function startDrag(event: React.PointerEvent, id: string) {
    if (!editing || !event.isPrimary || event.button !== 0) return
    if (tool === "split") {
      const plan = pointerToPlan(event)
      if (plan) splitAt(id, plan.x, plan.z)
      return
    }
    if (tool !== "select") return
    selectRoom(id)
    gesture.begin(event, surfaceRef.current, (start, dx, dz) => {
      const target = start.draft.rooms.find((item) => item.id === id)!
      const draft = moveRoom(start.draft, id, target.x + dx, target.z + dz, {
        guides: annotations.guides,
        keepOrigin: true,
      })
      return {
        state:
          draft === start.draft
            ? start
            : { ...start, draft, geometry: undefined },
      }
    })
  }

  function dragRoom(event: React.PointerEvent) {
    if (gesture.dragging) {
      gesture.move(event)
      return
    }
    annotations.move(event, tool === "measure")
    const plan = pointerToPlan(event)
    if (!plan) return

    if (tool === "split") {
      const target = roomAt(draft.rooms, plan.x, plan.z)
      setPreview(target ? { id: target.id, x: plan.x, z: plan.z } : null)
      return
    }
  }

  function startNotchDrag(event: React.PointerEvent, id: string) {
    gesture.begin(event, surfaceRef.current, (start, dx, dz) => {
      const target = start.draft.rooms.find((item) => item.id === id)!
      const handle = notchHandle(target)
      return {
        state: {
          ...start,
          geometry: undefined,
          draft: setNotch(
            start.draft,
            id,
            notchFromPoint(
              target,
              target.notch!.corner,
              handle.x + dx,
              handle.z + dz
            )
          ),
        },
      }
    })
  }

  function startResize(event: React.PointerEvent, handle: ResizeHandle) {
    if (!selected) return
    gesture.begin(event, surfaceRef.current, (start, dx, dz) =>
      resizeStructure(start, selected.id, handle, dx, dz, {
        guides: annotations.guides,
      })
    )
  }

  function resizeSelected(width: number, depth: number) {
    if (!selected || gesture.dragging) return
    const result = resizeStructure(
      history.present,
      selected.id,
      "se",
      width - selected.width,
      depth - selected.depth,
      { exact: true }
    )
    gesture.setError(result.error ?? "")
    if (result.state !== history.present) history.set(() => result.state)
  }

  function startOpeningDrag(
    event: React.PointerEvent,
    opening: Opening,
    wall: Wall,
    handle: OpeningHandle
  ) {
    if (!editing || (tool !== "select" && tool !== "opening")) return
    selectOpening(opening.id)
    gesture.begin(event, surfaceRef.current, (start, dx, dz) => ({
      state: {
        ...start,
        openings: adjustOpening(
          structureModel(start),
          opening.id,
          handle,
          alongWall(wall, [wall.a[0] + dx, wall.a[1] + dz])
        ),
      },
    }))
  }

  function editSelectedOpening(handle: OpeningHandle, delta: number) {
    if (!selectedOpening || gesture.dragging) return
    const next = adjustOpening(model, selectedOpening.id, handle, delta, false)
    if (next !== model.openings)
      history.set((current) => ({ ...current, openings: next }))
  }

  function openPlanFromMenu(mode: "file" | "public") {
    // Let the menu restore its trigger focus before the dialog takes focus.
    requestAnimationFrame(() => setImportMode(mode))
  }

  function importPlan(found: RoomDraft, areaPyeong: number) {
    if (saving) return
    const next = wallHeight === undefined ? found : { ...found, wallHeight }
    history.reset({ draft: next, openings: [] })
    annotations.reset()
    setSelectedWallId(null)
    setSelectedOpeningId(null)
    setAreaInput(areaPyeong)
    setSelectedId(next.rooms[0]?.id ?? null)
    setTool("select")
    setImportMode(null)
    setChoosingStart(false)
  }

  function fitArea() {
    history.set((current) => {
      const walls = structureModel(current).walls
      const result = fitToArea(
        current.draft,
        targetArea,
        current.openings,
        walls
      )
      return {
        draft: result.draft,
        openings: result.openings,
        poses: current.poses,
      }
    })
  }

  function restart() {
    const next = createDraft(clampArea(areaInput), undefined, wallHeight)
    history.reset({ draft: next, openings: [] })
    annotations.reset()
    setSelectedWallId(null)
    setSelectedOpeningId(null)
    setSelectedId(next.rooms[0].id)
    setTool("select")
    setChoosingStart(false)
  }

  function revert() {
    history.reset(initial)
    setSelectedWallId(null)
    setSelectedOpeningId(null)
    setSelectedId(initial.draft.rooms[0]?.id ?? null)
  }

  function toggleShape(target: RoomRect, corner: Corner | null) {
    editDraft((current) =>
      setNotch(
        current,
        target.id,
        corner
          ? {
              corner,
              width: round1(target.width / 3),
              depth: round1(target.depth / 3),
            }
          : undefined
      )
    )
  }

  function eraseWall(wall: Wall) {
    editDraft((current) => {
      const pair = roomsAcrossWall(current, wall)
      if (!pair) return current
      return mergeRooms(current, pair[0], pair[1])
    })
  }

  function placeOpening(wall: Wall, event: React.PointerEvent) {
    if (
      tool !== "opening" ||
      !editing ||
      !event.isPrimary ||
      event.button !== 0
    )
      return
    const plan = pointerToPlan(event)
    if (!plan) return
    const length = wallLength(wall)
    const along =
      ((plan.x - wall.a[0]) * (wall.b[0] - wall.a[0]) +
        (plan.z - wall.a[1]) * (wall.b[1] - wall.a[1])) /
      (length || 1)
    editOpenings((current) => addOpening(current, wall.id, openingType, along))
  }

  return (
    <div className="structure">
      <section className="viewport" aria-label="집 구조 편집">
        <div className="viewport-toolbar" inert={gesture.dragging || saving}>
          <div className="viewport-toolbar-group">
            <div
              className="plan-tool-buttons"
              role="group"
              aria-label="편집 도구"
            >
              {tools.map(({ id, label, icon, shortcut }) => (
                <ActionButton
                  key={id}
                  variant="ghost"
                  size="small"
                  aria-pressed={tool === id}
                  title={
                    shortcut ? `${label} (${shortcutText(shortcut)})` : label
                  }
                  onClick={() => selectTool(id)}
                >
                  <PrefixIcon svg={icon} />
                  <span className="plan-tool-label">{label}</span>
                </ActionButton>
              ))}
            </div>
            {tool === "guide" && (
              <ToolbarChoice
                items={[
                  { value: "x", label: "세로 가이드선" },
                  { value: "z", label: "가로 가이드선" },
                ]}
                value={annotations.guideAxis}
                onValueChange={annotations.setGuideAxis}
                aria-label="가이드선 방향"
              />
            )}
            {tool === "guide" && (
              <ActionButton
                variant="ghost"
                size="small"
                disabled={!annotations.hasGuides}
                onClick={annotations.clearGuides}
              >
                모두 지우기
              </ActionButton>
            )}
            {tool === "split" && (
              <>
                <span className="toolbar-divider" aria-hidden="true" />
                <ToolbarChoice
                  items={[
                    { value: "vertical", label: "세로로" },
                    { value: "horizontal", label: "가로로" },
                  ]}
                  value={axis}
                  onValueChange={setAxis}
                  aria-label="나누는 방향"
                />
              </>
            )}
            {tool === "opening" && (
              <>
                <span className="toolbar-divider" aria-hidden="true" />
                <ToolbarChoice
                  items={[
                    { value: "door", label: "문" },
                    { value: "window", label: "창" },
                  ]}
                  value={openingType}
                  onValueChange={setOpeningType}
                  aria-label="만들 개구부"
                />
              </>
            )}
          </div>
          <div className="viewport-toolbar-actions">
            <ActionButton
              variant="ghost"
              size="small"
              title={`방 추가 (${shortcutText("addRoom")})`}
              onClick={addNextRoom}
            >
              <PrefixIcon svg={<IconPlusLine />} />방 추가
            </ActionButton>
            <MenuRoot size="small" placement="bottom-end">
              <MenuTrigger asChild>
                <ActionButton variant="ghost" size="small" disabled={saving}>
                  새로 시작
                  <Icon svg={<IconChevronDownLine />} size="x4" />
                </ActionButton>
              </MenuTrigger>
              <MenuContent>
                <MenuGroup>
                  <MenuItem
                    label="도면 이미지로 시작"
                    description="도면을 읽어 방 배치 초안을 만들어요"
                    prefixIcon={<IconPictureLine />}
                    onClick={() => openPlanFromMenu("file")}
                  />
                  <MenuItem
                    label="공개 도면 찾기"
                    description="단지명이나 주소로 LH 평면도를 찾아요"
                    prefixIcon={<IconPictureLine />}
                    onClick={() => openPlanFromMenu("public")}
                  />
                  <MenuItem
                    label="평수로 새로 그리기"
                    description={`전용면적 ${targetArea}평짜리 빈 집에서 시작해요`}
                    prefixIcon={<IconGridLine />}
                    onClick={restart}
                  />
                </MenuGroup>
              </MenuContent>
            </MenuRoot>
            <span className="toolbar-divider" aria-hidden="true" />
            <ActionButton
              variant="ghost"
              size="small"
              layout="iconOnly"
              aria-label="실행 취소"
              title={`실행 취소 (${shortcutText("undo")})`}
              disabled={!history.canUndo}
              onClick={history.undo}
            >
              <Icon svg={<IconArrowUturnLeftLine />} size="x5" />
            </ActionButton>
            <ActionButton
              variant="ghost"
              size="small"
              layout="iconOnly"
              aria-label="다시 실행"
              title={`다시 실행 (${shortcutText("redo")})`}
              disabled={!history.canRedo}
              onClick={history.redo}
            >
              <Icon svg={<IconArrowUturnRightLine />} size="x5" />
            </ActionButton>
          </div>
        </div>

        <div className="viewport-canvas structure-canvas">
          <svg
            ref={surfaceRef}
            className="plan-surface"
            data-tool={tool}
            viewBox={viewBox}
            onPointerDown={(event) => {
              if (tool === "measure" || tool === "guide")
                annotations.mark(tool, event)
            }}
            onPointerMove={dragRoom}
            onPointerUp={(event) => {
              gesture.end(event)
              annotations.end(event)
            }}
            onPointerCancel={(event) => {
              gesture.cancelPointer(event)
              annotations.cancelDrag(event)
            }}
            onLostPointerCapture={(event) => {
              gesture.cancelPointer(event)
              annotations.cancelDrag(event)
            }}
            onPointerLeave={() => setPreview(null)}
            aria-label="방 배치 편집기"
          >
            <defs>
              <pattern
                id="plan-grid"
                width={1}
                height={1}
                patternUnits="userSpaceOnUse"
              >
                <path className="plan-grid-line" d="M 1 0 L 0 0 L 0 1" />
              </pattern>
            </defs>
            <rect
              className="plan-grid"
              x={left}
              y={top}
              width={width}
              height={height}
              fill="url(#plan-grid)"
            />

            {draft.rooms.map((item, index) => {
              const polygon = state.geometry
                ? model.rooms[index].polygon.map(([x, z]): Point2 => [
                    x + origin[0],
                    z + origin[1],
                  ])
                : roomPolygon(item)
              const [labelX, labelZ] = labelPoint(polygon)
              return (
                <g key={item.id}>
                  <polygon
                    className={`plan-room${item.id === selectedId ? " is-selected" : ""}`}
                    role="button"
                    tabIndex={tool === "select" ? 0 : -1}
                    aria-label={`${item.name} 선택`}
                    aria-pressed={item.id === selectedId}
                    onFocus={() => setFocusedRoomId(item.id)}
                    onBlur={() => setFocusedRoomId(null)}
                    onKeyDown={(event) => {
                      if (
                        (event.key === "Enter" || event.key === " ") &&
                        editing &&
                        tool === "select"
                      ) {
                        event.preventDefault()
                        selectRoom(item.id)
                      }
                    }}
                    points={polygon
                      .map((point) => `${point[0]},${point[1]}`)
                      .join(" ")}
                    onPointerDown={(event) => startDrag(event, item.id)}
                  />
                  <text className="plan-room-label" x={labelX} y={labelZ}>
                    {item.name}
                  </text>
                </g>
              )
            })}

            {preview &&
              (() => {
                const target = draft.rooms.find(
                  (item) => item.id === preview.id
                )
                if (!target) return null
                const vertical = axis === "vertical"
                const fits = vertical
                  ? target.width >= minRoomSize * 2
                  : target.depth >= minRoomSize * 2
                if (!fits) return null
                const cut = vertical
                  ? Math.min(
                      Math.max(preview.x, target.x + minRoomSize),
                      target.x + target.width - minRoomSize
                    )
                  : Math.min(
                      Math.max(preview.z, target.z + minRoomSize),
                      target.z + target.depth - minRoomSize
                    )
                const span = splitSpan(target, axis, cut)
                if (!span) return null
                return (
                  <line
                    className="plan-split-preview"
                    x1={vertical ? cut : span[0]}
                    y1={vertical ? span[0] : cut}
                    x2={vertical ? cut : span[1]}
                    y2={vertical ? span[1] : cut}
                  />
                )
              })()}

            {selected?.notch && tool === "select" && (
              <circle
                className="plan-notch-handle"
                cx={notchHandle(selected).x}
                cy={notchHandle(selected).z}
                r={0.22}
                onPointerDown={(event) => startNotchDrag(event, selected.id)}
              />
            )}

            <g transform={`translate(${origin[0]} ${origin[1]})`}>
              {model.walls.map((wall, index) => (
                <line
                  key={wall.id}
                  className="plan-wall"
                  role="button"
                  tabIndex={tool === "select" ? 0 : -1}
                  aria-label={`벽 ${index + 1} 선택 · ${length(wallLength(wall))}`}
                  aria-pressed={selectedWallId === wall.id}
                  onKeyDown={(event) => {
                    if (
                      (event.key === "Enter" || event.key === " ") &&
                      editing &&
                      tool === "select"
                    ) {
                      event.preventDefault()
                      selectWall(wall.id)
                    }
                  }}
                  x1={wall.a[0]}
                  y1={wall.a[1]}
                  x2={wall.b[0]}
                  y2={wall.b[1]}
                  strokeWidth={wall.thickness}
                  onPointerDown={(event) => {
                    if (!editing || !event.isPrimary || event.button !== 0)
                      return
                    if (tool === "erase") eraseWall(wall)
                    else if (tool === "select") selectWall(wall.id)
                    else placeOpening(wall, event)
                  }}
                />
              ))}

              {model.openings.map((opening) => {
                const wall = model.walls.find(
                  (item) => item.id === opening.wallId
                )
                if (!wall) return null
                const shape = openingShape(wall, opening)
                return (
                  <g
                    key={opening.id}
                    className={`plan-opening is-${opening.type}`}
                    role="button"
                    tabIndex={tool === "select" || tool === "opening" ? 0 : -1}
                    aria-label={`${opening.type === "door" ? "문" : "창문"} 선택 ${opening.id}`}
                    aria-pressed={opening.id === selectedOpeningId}
                    onKeyDown={(event) => {
                      if (
                        (event.key === "Enter" || event.key === " ") &&
                        editing &&
                        (tool === "select" || tool === "opening")
                      ) {
                        event.preventDefault()
                        selectOpening(opening.id)
                      }
                    }}
                    onPointerDown={(event) =>
                      startOpeningDrag(event, opening, wall, "move")
                    }
                  >
                    <line
                      className="plan-opening-hit"
                      x1={shape.start.x}
                      y1={shape.start.z}
                      x2={shape.end.x}
                      y2={shape.end.z}
                    />
                    <line
                      className="plan-opening-gap"
                      x1={shape.start.x}
                      y1={shape.start.z}
                      x2={shape.end.x}
                      y2={shape.end.z}
                      strokeWidth={wall.thickness + 0.02}
                    />
                    {opening.type === "door" ? (
                      <path
                        className="plan-door-swing"
                        d={`M ${shape.end.x} ${shape.end.z} A ${shape.width} ${shape.width} 0 0 1 ${shape.leaf.x} ${shape.leaf.z} L ${shape.start.x} ${shape.start.z}`}
                      />
                    ) : (
                      <line
                        className="plan-window-glass"
                        x1={shape.start.x}
                        y1={shape.start.z}
                        x2={shape.end.x}
                        y2={shape.end.z}
                        strokeWidth={wall.thickness * 0.4}
                      />
                    )}
                    {opening.id === selectedOpeningId &&
                      (tool === "select" || tool === "opening") &&
                      (["from", "to"] as const).map((handle) => {
                        const point =
                          handle === "from" ? shape.start : shape.end
                        return (
                          <g
                            key={handle}
                            className="plan-resize-handle"
                            transform={`translate(${point.x} ${point.z})`}
                            onPointerDown={(event) => {
                              event.stopPropagation()
                              startOpeningDrag(event, opening, wall, handle)
                            }}
                          >
                            <circle
                              className="plan-handle-hit"
                              r={14 / planScale}
                            />
                            <circle
                              className="plan-handle-dot"
                              r={5 / planScale}
                            />
                          </g>
                        )
                      })}
                    <line
                      className="plan-opening-focus"
                      x1={shape.start.x}
                      y1={shape.start.z}
                      x2={shape.end.x}
                      y2={shape.end.z}
                      strokeWidth={3 / planScale}
                    />
                  </g>
                )
              })}
            </g>
            {selected &&
              tool === "select" &&
              !selectedOpening &&
              (["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const).map(
                (handle) => {
                  const x =
                    selected.x +
                    (handle.includes("w")
                      ? 0
                      : handle.includes("e")
                        ? selected.width
                        : selected.width / 2)
                  const z =
                    selected.z +
                    (handle.includes("n")
                      ? 0
                      : handle.includes("s")
                        ? selected.depth
                        : selected.depth / 2)
                  return (
                    <g
                      key={handle}
                      className="plan-resize-handle"
                      aria-label={`${selected.name} ${handle} 크기 조절`}
                      style={{ cursor: `${handle}-resize` }}
                      transform={`translate(${x} ${z})`}
                      onPointerDown={(event) => startResize(event, handle)}
                    >
                      <circle className="plan-handle-hit" r={14 / planScale} />
                      <circle className="plan-handle-dot" r={5 / planScale} />
                    </g>
                  )
                }
              )}
            {draft.rooms
              .filter((item) => item.id === focusedRoomId)
              .map((item) => (
                <polygon
                  key={item.id}
                  className="plan-room-focus"
                  points={roomPolygon(item)
                    .map((point) => point.join(","))
                    .join(" ")}
                  strokeWidth={3 / planScale}
                />
              ))}
            <PlanRulers
              frame={frame}
              annotations={annotations}
              scale={planScale}
            />
            {showDimensions && (
              <AutoDimensions
                model={model}
                rooms={draft.rooms}
                origin={origin}
                unit={unit}
                scale={planScale}
              />
            )}
            <PlanAnnotations
              frame={frame}
              annotations={annotations}
              measuring={editing && tool === "measure"}
              unit={unit}
              scale={planScale}
            />
          </svg>

          <div aria-live="polite" aria-atomic="true" className="sr-only">
            {annotations.announcement}
          </div>

          <div
            className="viewport-overlay plan-view-options"
            role="group"
            aria-label="도면에 보이기"
            inert={!editing}
          >
            <ActionButton
              variant="ghost"
              size="xsmall"
              aria-pressed={showDimensions}
              onClick={() => setShowDimensions(!showDimensions)}
            >
              치수 표시
            </ActionButton>
            <ActionButton
              variant="ghost"
              size="xsmall"
              aria-pressed={annotations.guidesVisible}
              onClick={() =>
                annotations.setGuidesVisible(!annotations.guidesVisible)
              }
            >
              가이드선 표시
            </ActionButton>
          </div>

          {active ? (
            <SnackbarAvoidOverlap>
              <div className="viewport-overlay overlay-bottom-start viewport-hint">
                <Type variant="caption" role="status">
                  {gesture.error || activeTool.hint}
                </Type>
              </div>
            </SnackbarAvoidOverlap>
          ) : null}

          {choosingStart && (
            <div className="structure-start">
              <div className="structure-start-card">
                <ResultSection
                  size="medium"
                  asset={
                    <span className="result-asset">
                      <Icon svg={<IconPictureLine />} size="x8" />
                    </span>
                  }
                  title="집 구조부터 잡아 볼까요?"
                  description="도면 이미지가 있으면 방을 찾아 초안을 만들어 드려요. 없어도 빈 집에서 방을 나누며 그릴 수 있어요."
                  primaryActionProps={{
                    children: "도면 이미지로 시작",
                    disabled: saving,
                    onClick: () => setImportMode("file"),
                  }}
                  secondaryActionProps={{
                    children: "빈 집에서 그리기",
                    disabled: saving,
                    onClick: () => setChoosingStart(false),
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      <aside
        className="structure-inspector panel"
        aria-label="구조 정보"
        inert={gesture.dragging || saving}
      >
        <div className="panel-body">
          <MeasurementList annotations={annotations} unit={unit} />
          {selectedWall && !selectedOpening && (
            <section className="inspector-section" aria-label="선택한 벽">
              <Type variant="heading" as="h2">
                선택한 벽
              </Type>
              <QuantityList
                values={[
                  ["벽 길이", length(wallLength(selectedWall))],
                  ["벽 두께", length(selectedWall.thickness)],
                  ["벽 높이", length(model.wallHeight)],
                ]}
              />
            </section>
          )}
          {selectedOpening && limits && (
            <section
              className="inspector-section"
              aria-label="선택한 문 또는 창문"
            >
              <div className="inspector-section-heading">
                <Type variant="heading" as="h2">
                  선택한 {selectedOpening.type === "door" ? "문" : "창문"}
                </Type>
                <ActionButton
                  variant="ghost"
                  size="small"
                  color="fg.critical"
                  onClick={() => {
                    editOpenings((current) =>
                      removeOpening(current, selectedOpening.id)
                    )
                    setSelectedOpeningId(null)
                  }}
                >
                  삭제
                </ActionButton>
              </div>
              <MeterField
                key={`position-${selectedOpening.id}`}
                label="벽 시작점에서 거리"
                precision={2}
                inputPrecision={3}
                value={selectedOpening.from}
                min={limits.min}
                max={limits.max - (selectedOpening.to - selectedOpening.from)}
                onCommit={(value) =>
                  editSelectedOpening("move", value - selectedOpening.from)
                }
              />
              <MeterField
                key={`width-${selectedOpening.id}`}
                label="폭"
                precision={2}
                inputPrecision={3}
                value={selectedOpening.to - selectedOpening.from}
                min={minOpeningWidth}
                max={limits.max - selectedOpening.from}
                onCommit={(value) =>
                  editSelectedOpening(
                    "to",
                    value - (selectedOpening.to - selectedOpening.from)
                  )
                }
              />
              {selectedWall && (
                <QuantityList
                  values={[
                    ["벽 길이", length(wallLength(selectedWall))],
                    ["벽 두께", length(selectedWall.thickness)],
                    ["벽 높이", length(model.wallHeight)],
                    [
                      "높이",
                      length(selectedOpening.top - selectedOpening.bottom),
                    ],
                    ["아랫면 높이", length(selectedOpening.bottom)],
                    ["윗면 높이", length(selectedOpening.top)],
                  ]}
                />
              )}
              <Type variant="caption" as="p">
                같은 벽 안에서 이동할 수 있어요. 다른 문이나 창문을 넘을 수는
                없어요.
              </Type>
            </section>
          )}
          <section
            className="inspector-section"
            aria-labelledby="room-section-title"
          >
            <div className="inspector-section-heading">
              <Type variant="heading" as="h2" id="room-section-title">
                {selected ? "선택한 방" : "방"}
              </Type>
              {selected && (
                <ActionButton
                  variant="ghost"
                  size="small"
                  color="fg.critical"
                  disabled={draft.rooms.length <= 1}
                  onClick={deleteSelectedRoom}
                >
                  <PrefixIcon svg={<IconTrashcanLine />} />
                  삭제
                </ActionButton>
              )}
            </div>
            {selected ? (
              <>
                <TextField
                  label="이름"
                  size="medium"
                  value={selected.name}
                  onValueChange={({ value }) =>
                    editDraft(
                      (current) => renameRoom(current, selected.id, value),
                      `name:${selected.id}`
                    )
                  }
                >
                  <TextFieldInput maxLength={20} />
                </TextField>
                <div className="field-pair">
                  <MeterField
                    key={`w-${selected.id}`}
                    label="가로"
                    inputPrecision={3}
                    value={selected.width}
                    min={minRoomSize}
                    max={maxRoomSize}
                    onCommit={(width) => resizeSelected(width, selected.depth)}
                  />
                  <MeterField
                    key={`d-${selected.id}`}
                    label="세로"
                    inputPrecision={3}
                    value={selected.depth}
                    min={minRoomSize}
                    max={maxRoomSize}
                    onCommit={(depth) => resizeSelected(selected.width, depth)}
                  />
                </div>
                {roomStats && (
                  <QuantityList
                    values={[
                      [
                        "바닥 면적",
                        `${round(roomStats.floor)} ㎡ · ${round(roomStats.pyeong, 1)}평`,
                      ],
                      ["둘레", length(roomStats.perimeter)],
                      ["벽 높이", length(model.wallHeight)],
                      ["벽 면적", `${round(roomStats.walls)} ㎡`],
                      ["문", `${roomStats.counts.door}개`],
                      ["창문", `${roomStats.counts.window}개`],
                    ]}
                  />
                )}
                <div className="field-stack">
                  <Type variant="label" as="span">
                    모양
                  </Type>
                  <ToolbarChoice
                    items={[
                      { value: "rect", label: "ㅁ자" },
                      { value: "notch", label: "ㄱ자" },
                    ]}
                    value={selected.notch ? "notch" : "rect"}
                    onValueChange={(value) =>
                      toggleShape(
                        selected,
                        value === "notch"
                          ? (selected.notch?.corner ?? "ne")
                          : null
                      )
                    }
                    aria-label="방 모양"
                  />
                </div>
                {selected.notch && (
                  <SelectRoot
                    label="깎을 모서리"
                    value={[selected.notch.corner]}
                    onValueChange={([corner]) => {
                      if (corner) toggleShape(selected, corner as Corner)
                    }}
                    size="medium"
                  >
                    <SelectTrigger />
                    <SelectContent>
                      <SelectGroup>
                        {corners.map((corner) => (
                          <SelectItem
                            key={corner.id}
                            value={corner.id}
                            label={corner.label}
                          />
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </SelectRoot>
                )}
              </>
            ) : (
              <Type variant="description" as="p">
                이동 도구로 방을 누르면 이름과 크기를 바꿀 수 있어요.
              </Type>
            )}
          </section>

          <section
            className="inspector-section"
            aria-labelledby="house-section-title"
          >
            <Type variant="heading" as="h2" id="house-section-title">
              집 전체
            </Type>
            <dl className="stat-list">
              <div>
                <Type variant="description" as="dt">
                  크기
                </Type>
                <Type variant="label" as="dd" numeric>
                  {formatDimensions(
                    model.bounds.width,
                    model.bounds.depth,
                    unit
                  )}
                </Type>
              </div>
              <div>
                <Type variant="description" as="dt">
                  방
                </Type>
                <Type variant="label" as="dd" numeric>
                  {draft.rooms.length}개
                </Type>
              </div>
              <div>
                <Type variant="description" as="dt">
                  지금 면적
                </Type>
                <Type
                  variant="label"
                  as="dd"
                  numeric
                  color={offTarget ? "fg.warning" : undefined}
                >
                  {currentArea}평
                </Type>
              </div>
            </dl>
            <MeterField
              label="전용면적"
              value={areaInput}
              min={5}
              max={100}
              step={1}
              suffix="평"
              onCommit={setAreaInput}
            />
            <Type variant="caption" as="p">
              34평형 아파트의 전용면적은 약 25평이에요.
            </Type>
            <ActionButton
              variant="neutralWeak"
              size="small"
              disabled={!offTarget}
              onClick={fitArea}
            >
              모든 방을 {targetArea}평에 맞추기
            </ActionButton>
            <div
              className="plan-orientation"
              role="group"
              aria-labelledby="plan-orientation-title"
            >
              <Type variant="label" as="span" id="plan-orientation-title">
                평면 방향
              </Type>
              <div className="plan-orientation-buttons">
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  disabled={!validStructure || !editing}
                  title="시계 방향으로 90° 회전"
                  onClick={() =>
                    reorient({
                      mirrorX: false,
                      mirrorZ: false,
                      quarterTurns: 1,
                    })
                  }
                >
                  평면 회전
                </ActionButton>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  disabled={!validStructure || !editing}
                  onClick={() => reorient({ mirrorX: true, mirrorZ: false })}
                >
                  좌우 반전
                </ActionButton>
                <ActionButton
                  variant="neutralWeak"
                  size="small"
                  disabled={!validStructure || !editing}
                  onClick={() => reorient({ mirrorX: false, mirrorZ: true })}
                >
                  상하 반전
                </ActionButton>
              </div>
            </div>
          </section>

          {!validStructure && (
            <div className="inspector-section">
              {!connected && (
                <Callout
                  tone="critical"
                  title="떨어진 방이 있어요"
                  description="모든 방이 벽을 맞대고 이어져 있어야 저장할 수 있어요."
                />
              )}
              {overlapping && (
                <Callout
                  tone="critical"
                  title="겹친 방이 있어요"
                  description="서로 겹친 방을 옮겨서 벽끼리 맞닿게 해 주세요."
                />
              )}
            </div>
          )}
        </div>
        <footer className="panel-footer structure-actions">
          <ActionButton
            variant="neutralWeak"
            size="medium"
            disabled={!room || !dirty}
            onClick={revert}
          >
            되돌리기
          </ActionButton>
          <ActionButton
            variant="brandSolid"
            size="medium"
            disabled={!canApply}
            loading={saving}
            title={`${room ? "구조 저장" : "이 구조로 시작"} (${shortcutText("save")})`}
            onClick={apply}
          >
            {room ? "구조 저장" : "이 구조로 시작"}
          </ActionButton>
        </footer>
      </aside>

      {importMode && (
        <PlanImport
          startInFinder={importMode === "public"}
          initialArea={clampArea(areaInput)}
          onImport={importPlan}
          onDrawBlank={() => {
            setImportMode(null)
            // 처음 시작하는 중이면 이미 준비된 빈 집을 보여 주고, 아니면 평수로 새로 그립니다.
            if (choosingStart) setChoosingStart(false)
            else restart()
          }}
          onClose={() => setImportMode(null)}
        />
      )}
    </div>
  )
}
