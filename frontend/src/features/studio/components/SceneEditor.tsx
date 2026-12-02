import {
  lazy,
  useCallback,
  Suspense,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import {
  IconArrowUturnLeftLine,
  IconArrowUturnRightLine,
  IconCorner4InwardLine,
  IconCorner4OutwardLine,
  IconChevronDownLine,
  IconChevronRightLine,
  IconHouseLine,
  IconMapLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon, SuffixIcon } from "@seed-design/react"
import {
  Camera,
  Copy,
  DoorClosed,
  DoorOpen,
  Hand,
  Maximize,
  Minus,
  MousePointer2,
  Move,
  Plus,
  RotateCw,
  Ruler,
} from "lucide-react"
import type { ViewportCameraTools } from "../RoomScene"
import { HelpBubbleAnchor } from "seed-design/ui/help-bubble"
import type { CatalogPlacement } from "../catalog-drag"
import { ProgressCircle } from "seed-design/ui/progress-circle"
import {
  MenuRoot,
  MenuTrigger,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
} from "seed-design/ui/menu"

import { PanOnboarding } from "./PanOnboarding"
import { VrEntryCard } from "./VrEntryCard"
import { ToolbarChoice } from "@/components/kokoro/ToolbarChoice"
import { Type } from "@/components/kokoro/Type"
import { floorGhosts } from "@/features/studio/floor-stack"
import { roomForFurniture } from "@/features/studio/house-navigation"
import { doorMenuLabels } from "@/features/studio/room-door-labels"
import { useShortcut } from "@/features/studio/hooks/useShortcut"
import { shortcutText, type ShortcutId } from "@/features/studio/shortcuts"
import type {
  Furniture,
  Point2,
  Project,
  RoomLabel,
  ViewMode,
} from "@/features/studio/types"
import type {
  CursorTool,
  SceneContext,
} from "@/features/studio/scene-interaction"
import {
  CanvasMenu,
  type CanvasMenuTarget,
} from "@/features/editing/CanvasMenu"
import type {
  CameraAction,
  DesktopCamera,
} from "@/features/editing/camera-math"
import type { SelectionAction } from "@/features/editing/furniture-edits"

import type { ReadCamera } from "../render-shots/types"

const RenderStudio = lazy(async () => {
  const module = await import("../render-shots/RenderStudio")
  return { default: module.RenderStudio }
})

const RoomScene = lazy(async () => {
  const module = await import("@/features/studio/RoomScene")
  return { default: module.RoomScene }
})

const viewModes: { value: ViewMode; label: string }[] = [
  { value: "2d", label: "2D" },
  { value: "3d", label: "3D" },
  { value: "vr", label: "VR" },
]

const cursorTools: { value: CursorTool; label: string; icon: ReactNode }[] = [
  { value: "select", label: "선택", icon: <MousePointer2 /> },
  { value: "move", label: "가구 이동", icon: <Move /> },
  { value: "pan", label: "화면 이동", icon: <Hand /> },
]

const cameraLabels: Record<DesktopCamera, string> = {
  orbit: "궤도 보기",
  walk: "걷기",
  top: "위에서 보기",
}

const cursorShortcuts: Record<CursorTool, ShortcutId> = {
  select: "cursorSelect",
  move: "cursorMove",
  pan: "cursorPan",
}

const hints: Record<CursorTool, string> = {
  select: "가구를 눌러 선택해요. 문을 누르면 열고 닫을 수 있어요.",
  move: "가구는 벽에 맞춰 멈춰요. 문을 누르면 열고 닫을 수 있어요.",
  pan: "화면을 끌어서 옮겨요. 휠로 확대해요.",
}

export function SceneEditor({
  project,
  focusRoom,
  minimap,
  leadingControls,
  status,
  trailingControls,
  isMobile,
  selectedId,
  selectionActions,
  selectedIds,
  canPaste = false,
  canUngroup = false,
  onEdit,
  onCatalog,
  onBoxSelect,
  mode,
  canUndo,
  canRedo,
  onModeChange,
  onUndo,
  onRedo,
  onFullscreenError,
  onSelect,
  onEnterRoom,
  onShowHouse,
  viewForwardRef,
  onMove,
  onMoveEnd,
  onConstrainPose,
  onPlace,
  catalogPlacement,
  ghostFloors = false,
}: {
  ghostFloors?: boolean
  project: Project
  catalogPlacement?: CatalogPlacement
  focusRoom: RoomLabel | null
  minimap?: ReactNode
  leadingControls?: ReactNode
  status?: ReactNode
  trailingControls?: ReactNode
  isMobile?: boolean
  selectedId: string | null
  selectionActions?: { rotate: () => void; duplicate: () => void }
  selectedIds?: string[]
  canPaste?: boolean
  canUngroup?: boolean
  onEdit?: (action: SelectionAction, point?: Point2, targetId?: string) => void
  onCatalog?: (point?: Point2) => void
  onBoxSelect?: (ids: string[], extend: boolean) => void
  mode: ViewMode
  canUndo: boolean
  canRedo: boolean
  onModeChange: (mode: ViewMode) => void
  onUndo: () => void
  onRedo: () => void
  onFullscreenError: () => void
  /** 집 전체에서 빈 바닥을 누르면 그 방으로 들어갑니다. */
  onEnterRoom?: (index: number) => void
  onShowHouse: () => void
  /** 화면 위쪽이 평면도의 어느 방향인지 장면이 적어 둡니다. */
  viewForwardRef?: RefObject<Point2>
  onSelect: (id: string | null, extend?: boolean, preserve?: boolean) => void
  onMove: (id: string, x: number, z: number) => boolean
  onMoveEnd: () => void
  onConstrainPose: (
    item: Furniture,
    update: Partial<Pick<Furniture, "x" | "z" | "rotation">>
  ) => Furniture
  onPlace: (
    id: string,
    pose: Pick<Furniture, "x" | "z" | "rotation">
  ) => boolean
}) {
  const captureCamera = useRef<ReadCamera | null>(null)
  const [renderOpen, setRenderOpen] = useState(false)
  const { floors, activeFloorId } = project
  const ghosts = useMemo(
    () => (ghostFloors ? floorGhosts({ floors, activeFloorId }) : []),
    [ghostFloors, floors, activeFloorId]
  )
  const panelRef = useRef<HTMLElement>(null)
  const selectionTools = useRef<HTMLDivElement>(null)
  const scopeRef = useRef<HTMLElement>(null)
  const xrEntryRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const [context, setContext] = useState<CanvasMenuTarget | null>(null)
  const [camera, setCamera] = useState<DesktopCamera>("orbit")
  const [cameraRequest, setCameraRequest] = useState<{ action: CameraAction }>()
  const walking = mode === "3d" && camera === "walk"
  const actionsEnabled = mode !== "vr" && !context
  const ids = selectedIds ?? (selectedId ? [selectedId] : [])
  const selectedItems = project.furniture.filter((item) =>
    ids.includes(item.id)
  )
  const openContext = (target: SceneContext) => {
    canvasRef.current?.focus({ preventScroll: true })
    if (target.id) onSelect(target.id, false, true)
    setContext(target)
  }
  const openKeyboardContext = (alignment = false) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    openContext({
      id: selectedId,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    })
    if (alignment)
      setContext((target) => target && { ...target, alignment: true })
  }
  const chooseCamera = (next: DesktopCamera) => {
    setCamera(next)
    if (mode !== "3d") onModeChange("3d")
    if (next === "walk")
      requestAnimationFrame(() =>
        canvasRef.current?.focus({ preventScroll: true })
      )
  }
  const performCamera = (action: CameraAction) => {
    if (action === "fit" && walking) setCamera("orbit")
    setCameraRequest({ action })
  }
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMinimapOpen, setIsMinimapOpen] = useState(false)
  const [cameraTools, setCameraTools] = useState<ViewportCameraTools | null>(
    null
  )
  const [showDimensions, setShowDimensions] = useState(true)
  const [tool, setTool] = useState<CursorTool>("move")
  const [hintTool, setHintTool] = useState<CursorTool | null>(null)
  const hintId = useId()
  const hintTimerRef = useRef<number | undefined>(undefined)
  const hintClosedAtRef = useRef(0)
  const [doorStates, setDoorStates] = useState<Record<string, boolean>>({})
  const [doorMenuOpen, setDoorMenuOpen] = useState(false)
  const [highlightedDoorId, setHighlightedDoorId] = useState<string | null>(
    null
  )
  const onDoorChange = useCallback(function changeDoorState(
    id: string,
    open: boolean
  ) {
    setDoorStates((states) => ({ ...states, [id]: open }))
  }, [])
  const roomModel = project.room
  const doors =
    roomModel?.openings.filter((opening) => opening.type === "door") ?? []
  const doorLabels = roomModel ? doorMenuLabels(roomModel) : null
  const allDoorsOpen = doors.every((door) => doorStates[door.id] === true)
  const allDoorsClosed = doors.every((door) => !doorStates[door.id])
  const changeAllDoors = (open: boolean) => {
    setDoorStates((states) => {
      const next = { ...states }
      for (const door of doors) next[door.id] = open
      return next
    })
  }
  const minimapButtonRef = useRef<HTMLButtonElement>(null)
  const showMinimap =
    Boolean(minimap) && (mode === "3d" || (mode === "2d" && Boolean(focusRoom)))
  const rooms = project.room?.rooms
  const focusIndex = focusRoom && rooms ? rooms.indexOf(focusRoom) : -1
  // VR에서는 고른 방에서 출발해 집 전체를 걸어 다닐 수 있습니다.
  const visibleFurniture =
    mode !== "vr" && focusIndex >= 0 && rooms
      ? project.furniture.filter(
          (item) =>
            ids.includes(item.id) ||
            roomForFurniture(rooms, item) === focusIndex
        )
      : project.furniture

  useEffect(function synchronizeFullscreen() {
    const syncFullscreen = () => {
      setIsFullscreen(document.fullscreenElement === panelRef.current)
    }
    document.addEventListener("fullscreenchange", syncFullscreen)
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreen)
  }, [])

  useEffect(
    function closeMinimapOnEscape() {
      if (!isMobile || !isMinimapOpen) return
      const closeOnEscape = (event: KeyboardEvent) => {
        if (event.key !== "Escape") return
        setIsMinimapOpen(false)
        minimapButtonRef.current?.focus()
      }
      document.addEventListener("keydown", closeOnEscape)
      return () => document.removeEventListener("keydown", closeOnEscape)
    },
    [isMobile, isMinimapOpen]
  )

  const showToolHintSoon = (value: CursorTool, at: number) => {
    window.clearTimeout(hintTimerRef.current)
    const delay = at - hintClosedAtRef.current < 300 ? 0 : 600
    hintTimerRef.current = window.setTimeout(() => setHintTool(value), delay)
  }

  const hideToolHint = (at = 0) => {
    window.clearTimeout(hintTimerRef.current)
    setHintTool((current) => {
      if (current) hintClosedAtRef.current = at
      return null
    })
  }

  useEffect(function clearToolHintTimer() {
    return () => window.clearTimeout(hintTimerRef.current)
  }, [])

  const toggleFullscreen = () => {
    const panel = panelRef.current
    if (!panel) return
    const action = isFullscreen
      ? document.exitFullscreen()
      : panel.requestFullscreen()
    action.catch(onFullscreenError)
  }

  useShortcut("undo", onUndo)
  useShortcut("redo", onRedo)
  useShortcut("toggleDimension", () =>
    onModeChange(mode === "2d" ? "3d" : "2d")
  )
  useShortcut("fullscreen", toggleFullscreen)
  useShortcut("cursorSelect", () => setTool("select"), {
    enabled: mode !== "vr",
  })
  useShortcut("cursorMove", () => setTool("move"), { enabled: mode !== "vr" })
  useShortcut("cursorPan", () => setTool("pan"), { enabled: mode !== "vr" })

  const modePicker = (
    <ToolbarChoice
      items={viewModes.map((item) =>
        item.value === "vr"
          ? item
          : {
              ...item,
              title: `2D와 3D 바꾸기 (${shortcutText("toggleDimension")})`,
            }
      )}
      value={mode}
      onValueChange={onModeChange}
      aria-label="보기 방식"
    />
  )

  useShortcut("duplicate", () => onEdit?.("duplicate"), {
    enabled: actionsEnabled && ids.length > 0,
  })
  useShortcut("copyFurniture", () => onEdit?.("copy"), {
    enabled: actionsEnabled && ids.length > 0,
  })
  useShortcut("pasteFurniture", () => onEdit?.("paste"), {
    enabled: actionsEnabled && canPaste,
  })
  useShortcut(
    "lockFurniture",
    () =>
      onEdit?.(selectedItems.every((item) => item.locked) ? "unlock" : "lock"),
    { enabled: actionsEnabled && ids.length > 0 }
  )
  useShortcut("wallFurniture", () => onEdit?.("wall"), {
    enabled: actionsEnabled && ids.length === 1,
  })
  useShortcut("centerFurniture", () => onEdit?.("roomCenter"), {
    enabled: actionsEnabled && ids.length === 1,
  })
  useShortcut("alignFurniture", () => openKeyboardContext(true), {
    enabled: actionsEnabled && ids.length > 1,
  })
  useShortcut("contextMenu", () => openKeyboardContext(), {
    enabled: actionsEnabled,
  })
  useShortcut("groupFurniture", () => onEdit?.("group"), {
    enabled: actionsEnabled && ids.length > 1,
  })
  useShortcut("ungroupFurniture", () => onEdit?.("ungroup"), {
    enabled: actionsEnabled && canUngroup,
  })
  useShortcut("topCamera", () => chooseCamera("top"), {
    enabled: actionsEnabled,
  })
  useShortcut("walkCamera", () => chooseCamera("walk"), {
    enabled: actionsEnabled,
  })
  useShortcut("orbitCamera", () => chooseCamera("orbit"), {
    enabled: actionsEnabled,
  })
  useShortcut("fitCamera", () => performCamera("fit"), {
    enabled: actionsEnabled,
  })
  useShortcut("resetCamera", () => performCamera("reset"), {
    enabled: actionsEnabled,
  })
  useShortcut("zoomIn", () => performCamera("zoomIn"), {
    enabled: actionsEnabled,
  })
  useShortcut("zoomOut", () => performCamera("zoomOut"), {
    enabled: actionsEnabled,
  })

  return (
    <section ref={panelRef} className="viewport" aria-label="배치 화면">
      <div className="viewport-toolbar viewport-toolbar-arrange">
        {leadingControls && (
          <div className="viewport-toolbar-group">{leadingControls}</div>
        )}
        <nav
          ref={scopeRef}
          className="viewport-scope"
          aria-label="공간 보기"
          tabIndex={-1}
        >
          {focusRoom ? (
            <>
              <ActionButton
                variant="ghost"
                size="small"
                onClick={() => {
                  onShowHouse()
                  scopeRef.current?.focus()
                }}
              >
                집 전체
              </ActionButton>
              <Icon svg={<IconChevronRightLine />} size="x3" aria-hidden />
              <Type
                variant="label"
                aria-current="location"
                title={focusRoom.name}
                maxLines={1}
              >
                {focusRoom.name}
              </Type>
            </>
          ) : (
            <>
              <Icon svg={<IconHouseLine />} size="x4" aria-hidden />
              <Type variant="label" aria-current="location">
                집 전체
              </Type>
            </>
          )}
        </nav>
        <div className="viewport-toolbar-group">
          {(isMobile || mode === "vr") && modePicker}
          {mode === "3d" && (
            <MenuRoot size="small" placement="bottom-start">
              <MenuTrigger asChild>
                <ActionButton
                  variant="ghost"
                  size="small"
                  aria-label={`카메라 보기: ${cameraLabels[camera]}`}
                  title="카메라 보기 바꾸기"
                >
                  {cameraLabels[camera]}
                  <SuffixIcon svg={<IconChevronDownLine />} />
                </ActionButton>
              </MenuTrigger>
              <MenuContent
                aria-label="카메라 보기"
                positionerContainer={panelRef}
              >
                {(
                  [
                    ["orbit", "orbitCamera"],
                    ["walk", "walkCamera"],
                    ["top", "topCamera"],
                  ] as const
                ).map(([value, shortcut]) => (
                  <MenuItem
                    key={value}
                    label={cameraLabels[value]}
                    description={shortcutText(shortcut)}
                    onClick={() => chooseCamera(value)}
                  />
                ))}
              </MenuContent>
            </MenuRoot>
          )}
        </div>
        {status && <div className="viewport-toolbar-status">{status}</div>}
        <div className="viewport-toolbar-actions">
          <ActionButton
            variant="ghost"
            size="small"
            aria-label="렌더 스튜디오 열기"
            title="렌더 스튜디오"
            onClick={() => setRenderOpen(true)}
          >
            <Camera size={18} aria-hidden />
          </ActionButton>
          {mode !== "vr" && doors.length > 0 && (
            <MenuRoot
              size="small"
              placement="bottom-end"
              open={doorMenuOpen}
              onOpenChange={(open, details) => {
                if (details?.reason === "itemClick") return
                setDoorMenuOpen(open)
                if (!open) setHighlightedDoorId(null)
              }}
            >
              <MenuTrigger asChild>
                <ActionButton
                  variant="ghost"
                  size="small"
                  layout="iconOnly"
                  aria-label="문 열고 닫기"
                  title="문 열고 닫기"
                >
                  <Icon svg={<DoorOpen />} size="x5" />
                </ActionButton>
              </MenuTrigger>
              <MenuContent className="door-menu" aria-label="문 열고 닫기">
                {doors.length > 1 && (
                  <MenuGroup>
                    <MenuGroupLabel>모든 문</MenuGroupLabel>
                    <MenuItem
                      label="모두 열기"
                      prefixIcon={<DoorOpen />}
                      disabled={allDoorsOpen}
                      onClick={() => changeAllDoors(true)}
                    />
                    <MenuItem
                      label="모두 닫기"
                      prefixIcon={<DoorClosed />}
                      disabled={allDoorsClosed}
                      onClick={() => changeAllDoors(false)}
                    />
                  </MenuGroup>
                )}
                <MenuGroup>
                  {doors.length > 1 && <MenuGroupLabel>각 문</MenuGroupLabel>}
                  {doors.map((door) => (
                    <MenuItem
                      key={door.id}
                      label={
                        <span className="door-menu-row">
                          <span>{doorLabels?.get(door.id) ?? "문"}</span>
                          <span className="door-menu-row-action">
                            {doorStates[door.id] ? "닫기" : "열기"}
                          </span>
                        </span>
                      }
                      onPointerEnter={() => setHighlightedDoorId(door.id)}
                      onPointerLeave={() => setHighlightedDoorId(null)}
                      onFocus={() => setHighlightedDoorId(door.id)}
                      onBlur={() => setHighlightedDoorId(null)}
                      onClick={() =>
                        onDoorChange(door.id, !doorStates[door.id])
                      }
                    />
                  ))}
                </MenuGroup>
              </MenuContent>
            </MenuRoot>
          )}
          {mode !== "vr" && (
            <span className="toolbar-divider" aria-hidden="true" />
          )}
          <ActionButton
            variant="ghost"
            size="small"
            layout="iconOnly"
            aria-label="실행 취소"
            title={`실행 취소 (${shortcutText("undo")})`}
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Icon svg={<IconArrowUturnLeftLine />} size="x5" />
          </ActionButton>
          <ActionButton
            variant="ghost"
            size="small"
            layout="iconOnly"
            aria-label="다시 실행"
            title={`다시 실행 (${shortcutText("redo")})`}
            disabled={!canRedo}
            onClick={onRedo}
          >
            <Icon svg={<IconArrowUturnRightLine />} size="x5" />
          </ActionButton>
          <span
            className="toolbar-divider fullscreen-control"
            aria-hidden="true"
          />
          <ActionButton
            className="fullscreen-control"
            variant="ghost"
            size="small"
            layout="iconOnly"
            aria-label={
              isFullscreen ? "전체 화면 끝내기" : "전체 화면으로 보기"
            }
            aria-pressed={isFullscreen}
            title={`${isFullscreen ? "전체 화면 끝내기" : "전체 화면으로 보기"} (${shortcutText("fullscreen")})`}
            onClick={toggleFullscreen}
          >
            <Icon
              svg={
                isFullscreen ? (
                  <IconCorner4InwardLine />
                ) : (
                  <IconCorner4OutwardLine />
                )
              }
              size="x5"
            />
          </ActionButton>
          {trailingControls && (
            <>
              <span className="toolbar-divider" aria-hidden="true" />
              {trailingControls}
            </>
          )}
        </div>
      </div>
      {/* 방향키 단축키는 어디서나 동작하지만, 키보드로 이 영역에 멈춰 방법을 읽게 합니다. */}
      <div
        ref={canvasRef}
        className="viewport-canvas"
        {...(mode !== "vr" && {
          "aria-keyshortcuts": "Shift+F10 ContextMenu",
          onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
            if (
              context ||
              event.target !== event.currentTarget ||
              event.nativeEvent.isComposing
            )
              return
            if (
              event.key === "ContextMenu" ||
              (event.key === "F10" && event.shiftKey)
            ) {
              event.preventDefault()
              event.stopPropagation()
              openKeyboardContext()
            }
          },
          onContextMenu: (event: React.MouseEvent<HTMLDivElement>) => {
            if (
              event.defaultPrevented ||
              (event.target instanceof Element &&
                event.target.closest(".viewport-overlay"))
            )
              return
            event.preventDefault()
            openContext({
              id: null,
              clientX: event.clientX,
              clientY: event.clientY,
            })
          },
          role: "group",
          tabIndex: 0,
          "aria-label": "가구 편집 영역",
          "aria-describedby": "viewport-keyboard-help",
        })}
      >
        {mode !== "vr" && (
          <div className="viewport-overlay overlay-top-start viewport-keyboard-help">
            <Type
              variant="label"
              as="p"
              id="viewport-keyboard-help"
              className="viewport-hint"
            >
              {walking ? (
                "WASD나 방향키로 걸어요. 화면을 끌어서 둘러봐요."
              ) : (
                <>
                  가구를 고르고 방향키를 누르면 0.1 m씩 옮겨요. Shift와 함께
                  누르면 0.5 m씩 옮기고, {shortcutText("rotate")} 키로 90°
                  돌려요. {shortcutText("guide")} 키로 단축키를 모두 볼 수
                  있어요.
                </>
              )}
            </Type>
          </div>
        )}
        <Suspense
          fallback={
            <div className="viewport-loading" aria-live="polite">
              <div className="loading-row">
                <ProgressCircle size="24" />
                <Type variant="description">3D 공간을 준비하고 있어요</Type>
              </div>
            </div>
          }
        >
          <RoomScene
            paused={renderOpen}
            cameraRef={captureCamera}
            dimensions={project.dimensions}
            showDimensions={showDimensions}
            onCameraTools={setCameraTools}
            furniture={visibleFurniture}
            selectedId={selectedId}
            selectionToolsRef={selectionTools}
            selectedIds={selectedIds}
            onContext={openContext}
            onBoxSelect={onBoxSelect}
            cameraMode={camera}
            cameraRequest={cameraRequest}
            mode={mode}
            tool={tool}
            room={project.room}
            focusRoom={focusRoom}
            onSelect={onSelect}
            onEnterRoom={onEnterRoom}
            viewForwardRef={viewForwardRef}
            onMove={onMove}
            onMoveEnd={onMoveEnd}
            onConstrainPose={onConstrainPose}
            onPlace={onPlace}
            catalogPlacement={catalogPlacement}
            doorStates={doorStates}
            highlightedDoorId={highlightedDoorId}
            onDoorChange={onDoorChange}
            xrEntryContainer={xrEntryRef}
            ghosts={ghosts}
          />
        </Suspense>
        {!isMobile && mode !== "vr" && (
          <div className="viewport-overlay viewport-mode-picker">
            {modePicker}
          </div>
        )}
        {mode !== "vr" && (
          <div
            className="viewport-overlay viewport-camera-tools"
            role="group"
            aria-label="화면 조정"
          >
            <button
              type="button"
              aria-label="축소"
              title="축소"
              disabled={!cameraTools}
              onClick={() => cameraTools?.zoom(1.25)}
            >
              <Minus size={16} />
            </button>
            <button
              type="button"
              aria-label="확대"
              title="확대"
              disabled={!cameraTools}
              onClick={() => cameraTools?.zoom(0.8)}
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              aria-label="화면에 맞추기"
              title="화면에 맞추기"
              disabled={!cameraTools}
              onClick={() => cameraTools?.fit()}
            >
              <Maximize size={16} />
            </button>
            {mode === "2d" && roomModel && (
              <button
                type="button"
                aria-label="벽 치수"
                title="벽 치수"
                aria-pressed={showDimensions}
                onClick={() => setShowDimensions((value) => !value)}
              >
                <Ruler size={16} />
              </button>
            )}
          </div>
        )}
        {selectedId && selectionActions && !isMobile && mode !== "vr" && (
          <div
            className="viewport-overlay selection-tools"
            role="group"
            aria-label="선택 가구 도구"
            ref={selectionTools}
            hidden
          >
            <button
              type="button"
              aria-label="선택 가구 90도 회전"
              title="90도 회전"
              onClick={selectionActions.rotate}
            >
              <RotateCw size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="선택 가구 복사"
              title="가구 복사"
              onClick={selectionActions.duplicate}
            >
              <Copy size={16} aria-hidden="true" />
            </button>
          </div>
        )}
        {mode === "vr" && (
          <VrEntryCard
            room={project.room}
            focusRoom={focusRoom}
            minimap={minimap}
            entryRef={xrEntryRef}
            onReturn={() => {
              onModeChange("3d")
              scopeRef.current?.focus()
            }}
          />
        )}
        {showMinimap && !isMobile && (
          <div className="viewport-overlay overlay-top-end viewport-minimap">
            {minimap}
          </div>
        )}
        {showMinimap && isMobile && (
          <div className="viewport-overlay viewport-minimap-mobile">
            {isMinimapOpen && (
              <div id="viewport-minimap-panel" className="viewport-minimap">
                {minimap}
              </div>
            )}
            <ActionButton
              ref={minimapButtonRef}
              className="viewport-minimap-toggle"
              variant="neutralWeak"
              size="medium"
              aria-label={isMinimapOpen ? "미니맵 닫기" : "미니맵 열기"}
              aria-expanded={isMinimapOpen}
              aria-controls={
                isMinimapOpen ? "viewport-minimap-panel" : undefined
              }
              onClick={() => setIsMinimapOpen((open) => !open)}
            >
              <Icon svg={<IconMapLine />} size="x5" />
              미니맵
            </ActionButton>
          </div>
        )}
        {mode !== "vr" && !walking && (
          <div className="viewport-overlay viewport-tool-rail">
            <ToolbarChoice
              items={cursorTools.map((item) => ({
                ...item,
                "aria-describedby": `${hintId}-${item.value}`,
                shortcut: shortcutText(cursorShortcuts[item.value]),
              }))}
              value={tool}
              onValueChange={setTool}
              aria-label="커서 도구"
              iconOnly
              renderItem={(item, button) => (
                <HelpBubbleAnchor
                  placement="right"
                  open={hintTool === item.value}
                  onOpenChange={(open) => !open && hideToolHint()}
                  title={`${item.label} · ${shortcutText(cursorShortcuts[item.value])}`}
                  description={
                    hints[item.value] +
                    (item.value === "pan" && mode === "3d"
                      ? " 오른쪽 버튼을 누르고 끌면 회전해요."
                      : "")
                  }
                  positionerProps={{
                    role: "presentation",
                    "aria-hidden": hintTool !== item.value,
                  }}
                  contentProps={{
                    id: item["aria-describedby"],
                    role: "tooltip",
                    "aria-hidden": hintTool !== item.value,
                    maxWidth: "20rem",
                  }}
                >
                  <span
                    className="viewport-cursor-tool"
                    onPointerEnter={(event) => {
                      if (event.pointerType === "mouse")
                        showToolHintSoon(item.value, event.timeStamp)
                    }}
                    onPointerLeave={(event) => hideToolHint(event.timeStamp)}
                    onPointerDown={() => hideToolHint()}
                    onFocus={(event) => {
                      if (event.target.matches(":focus-visible"))
                        setHintTool(item.value)
                    }}
                    onBlur={() => hideToolHint()}
                  >
                    {button}
                  </span>
                </HelpBubbleAnchor>
              )}
            />
            <PanOnboarding mode={mode} />
          </div>
        )}
      </div>
      {renderOpen && (
        <Suspense fallback={null}>
          <RenderStudio
            key={project.id}
            editorAvailable={mode === "3d"}
            editorFurniture={visibleFurniture}
            project={project}
            initialRoom={
              focusRoom
                ? (project.room?.rooms.indexOf(focusRoom) ?? 0)
                : (project.room?.rooms.findIndex(
                    (room) => room.name === "거실"
                  ) ?? 0)
            }
            focusRoom={focusRoom}
            cameraRef={captureCamera}
            onClose={() => setRenderOpen(false)}
          />
        </Suspense>
      )}
      {context && mode !== "vr" && (
        <CanvasMenu
          target={context}
          items={selectedItems}
          canPaste={canPaste}
          canUngroup={canUngroup}
          onAction={onEdit}
          onAdd={onCatalog}
          container={panelRef}
          onClose={(restore) => {
            setContext(null)
            if (restore) canvasRef.current?.focus({ preventScroll: true })
          }}
        />
      )}
    </section>
  )
}
