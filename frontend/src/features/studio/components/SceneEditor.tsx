import { EyeOff } from "lucide-react"
import {
  lazy,
  useCallback,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import {
  IconArrowUturnLeftLine,
  IconArrowUturnRightLine,
  IconChevronRightLine,
  IconCorner4InwardLine,
  IconCorner4OutwardLine,
  IconHandPointUpLine,
  IconHandWaveLine,
  IconHouseLine,
  IconMapLine,
  IconSofaLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Icon } from "@seed-design/react"
import {
  ArrowUp,
  ArrowDown,
  Camera,
  Copy,
  RotateCw,
  DoorClosed,
  DoorOpen,
  Maximize,
  Minus,
  Plus,
  Ruler,
} from "lucide-react"
import {
  defaultWalkLens,
  maxEyeHeightCm,
  noWalkingSpace,
  type DesktopCamera,
} from "../../editing/camera-math"
import type { ViewportCameraTools } from "../RoomScene"
import { HelpBubbleAnchor } from "seed-design/ui/help-bubble"
import { activeFloorId } from "../floors"
import type { ApplyFinish } from "../finish-drag"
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

import { SnackbarAvoidOverlap } from "seed-design/ui/snackbar"
import { FurnitureMirrorButtons } from "./FurnitureMirrorButtons"
import { WalkCameraSettings } from "./WalkCameraSettings"
import { PanOnboarding } from "./PanOnboarding"
import { VrEntryCard } from "./VrEntryCard"
import type { VrGuideMode } from "../vr-guide"
import { ToolbarChoice } from "@/components/kokoro/ToolbarChoice"
import { Type } from "@/components/kokoro/Type"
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
import type { CursorTool } from "@/features/studio/scene-interaction"

import type { ReadCamera } from "../render-shots/types"

const RenderStudio = lazy(async () => {
  const module = await import("../render-shots/RenderStudio")
  return { default: module.RenderStudio }
})

const RoomScene = lazy(async () => {
  const module = await import("@/features/studio/RoomScene")
  return { default: module.RoomScene }
})

function useSceneVisibilityPreference(key: string, defaultVisible: boolean) {
  const [visible, setVisible] = useState(() => {
    try {
      const stored = localStorage.getItem(key)
      if (stored === "true" || stored === "false") return stored === "true"
    } catch {
      // Browser storage can be blocked even when the editor is available.
    }
    return defaultVisible
  })

  function changeVisibility(next: boolean) {
    setVisible(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {
      // Keep the choice for the current editor when it cannot be saved.
    }
  }
  return [visible, changeVisibility] as const
}

const viewModes: { value: ViewMode; label: string }[] = [
  { value: "2d", label: "2D" },
  { value: "3d", label: "3D" },
  { value: "vr", label: "VR" },
]

const cursorTools: { value: CursorTool; label: string; icon: ReactNode }[] = [
  { value: "select", label: "선택", icon: <IconHandPointUpLine /> },
  { value: "move", label: "가구 이동", icon: <IconSofaLine /> },
  { value: "pan", label: "화면 이동", icon: <IconHandWaveLine /> },
]

const cursorShortcuts: Record<CursorTool, ShortcutId> = {
  select: "cursorSelect",
  move: "cursorMove",
  pan: "cursorPan",
}

const hints: Record<CursorTool, string> = {
  select: "가구를 눌러 선택해요. 문을 누르면 열고 닫을 수 있어요.",
  move: "가구를 다른 방까지 끌어 옮길 수 있어요.",
  pan: "화면을 끌어서 옮겨요. 휠로 확대해요.",
}

export function SceneEditor({
  project,
  focusRoom,
  minimap,
  placementNotice,
  isMobile,
  selectedId,
  selectionActions,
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
  onDropFinish,
}: {
  project: Project
  onDropFinish?: ApplyFinish
  catalogPlacement?: CatalogPlacement
  focusRoom: RoomLabel | null
  minimap?: ReactNode
  placementNotice?: ReactNode
  isMobile?: boolean
  selectedId: string | null
  selectionActions?: {
    rotate: () => void
    hide?: () => void
    duplicate: () => void
    flip: (axis: "flipX" | "flipZ") => void
  }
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
  onSelect: (id: string | null) => void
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
  const [cameraMode, setCameraMode] = useState<DesktopCamera>("orbit")
  const [walkLens, setWalkLens] = useState(defaultWalkLens)
  const maxHeightCm = maxEyeHeightCm(
    project.room?.wallHeight ?? project.dimensions.height
  )
  const changeWalkFov = useCallback((fov: number) => {
    setWalkLens((lens) => ({ ...lens, fov }))
  }, [])
  const [walkMessage, setWalkMessage] = useState("")
  const walking = mode === "3d" && cameraMode === "walk"
  const canvasRegion = useRef<HTMLDivElement>(null)
  const changeCamera = (next: DesktopCamera) => {
    setWalkMessage("")
    setCameraMode(next)
  }
  useEffect(
    function focusWalkingViewport() {
      if (walking) canvasRegion.current?.focus({ preventScroll: true })
    },
    [walking]
  )
  const walkFromVr = useCallback(
    function enterDesktopWalk() {
      onModeChange("3d")
      setCameraMode("walk")
    },
    [onModeChange]
  )
  const walkUnavailable = useCallback(function reportNoWalkingSpace() {
    setCameraMode("orbit")
    setWalkMessage(noWalkingSpace)
  }, [])
  if (mode !== "3d" && (cameraMode !== "orbit" || walkMessage)) {
    setCameraMode("orbit")
    setWalkMessage("")
  }
  const captureCamera = useRef<ReadCamera | null>(null)
  const [renderOpen, setRenderOpen] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const selectionTools = useRef<HTMLDivElement>(null)
  const scopeRef = useRef<HTMLElement>(null)
  const xrEntryRef = useRef<HTMLDivElement>(null)
  const [vrGuideMode, setVrGuideMode] = useState<VrGuideMode | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isMinimapOpen, setIsMinimapOpen] = useState(false)
  const [cameraTools, setCameraTools] = useState<ViewportCameraTools | null>(
    null
  )
  const [showDimensions, setShowDimensions] = useSceneVisibilityPreference(
    "kokoro-plan-dimensions-v1",
    true
  )
  const [showOverviewRoomNames, setShowOverviewRoomNames] =
    useSceneVisibilityPreference("kokoro-overview-room-names-v1", true)
  const [showInteriorRoomNames, setShowInteriorRoomNames] =
    useSceneVisibilityPreference("kokoro-interior-room-names-v1", false)
  const roomNameToggle = (
    <label className="scene-room-names">
      <input
        type="checkbox"
        checked={showInteriorRoomNames}
        onChange={(event) =>
          setShowInteriorRoomNames(event.currentTarget.checked)
        }
      />
      방 이름 표시
    </label>
  )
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
  const selectedFurniture = project.furniture.find(
    (item) => item.id === selectedId
  )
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
    !walking &&
    Boolean(minimap) &&
    (mode === "3d" || (mode === "2d" && Boolean(focusRoom)))
  const rooms = project.room?.rooms
  const focusIndex = focusRoom && rooms ? rooms.indexOf(focusRoom) : -1
  // VR에서는 고른 방에서 출발해 집 전체를 걸어 다닐 수 있습니다.
  const visibleFurniture =
    mode !== "vr" && !walking && focusIndex >= 0 && rooms
      ? project.furniture.filter(
          (item) =>
            item.id === selectedId ||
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
  return (
    <section ref={panelRef} className="viewport" aria-label="배치 화면">
      <div className="viewport-toolbar viewport-toolbar-arrange">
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
          {placementNotice}
        </nav>
        {(isMobile || mode === "vr") && modePicker}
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
                  aria-label="문 열고 닫기"
                >
                  문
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
        </div>
      </div>
      {/* 방향키 단축키는 어디서나 동작하지만, 키보드로 이 영역에 멈춰 방법을 읽게 합니다. */}
      <div
        ref={canvasRegion}
        className="viewport-canvas"
        onKeyDown={(event) => {
          if (
            walking &&
            event.key === "Escape" &&
            event.target === event.currentTarget
          ) {
            event.stopPropagation()
            changeCamera("orbit")
          }
        }}
        {...(mode !== "vr" && {
          role: "group",
          tabIndex: 0,
          "aria-label": walking ? "걷기 영역" : "가구 편집 영역",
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
                "방향키나 WASD로 걸어요. 화면을 끌거나 Q와 E로 방향을 바꿔요. Esc를 누르면 둘러보기로 돌아가요."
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
            walkScope={JSON.stringify([
              project.id,
              activeFloorId(project),
              focusIndex,
            ])}
            cameraMode={mode === "3d" ? cameraMode : "orbit"}
            onWalkInstead={walkFromVr}
            onVrGuideMode={setVrGuideMode}
            onWalkUnavailable={walkUnavailable}
            walkLens={walkLens}
            onWalkFovChange={changeWalkFov}
            paused={renderOpen}
            cameraRef={captureCamera}
            dimensions={project.dimensions}
            showOverviewRoomNames={showOverviewRoomNames}
            showInteriorRoomNames={showInteriorRoomNames}
            showDimensions={showDimensions}
            onCameraTools={setCameraTools}
            furniture={visibleFurniture}
            selectedId={walking ? null : selectedId}
            selectionToolsRef={selectionTools}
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
            onDropFinish={onDropFinish}
            doorStates={doorStates}
            highlightedDoorId={highlightedDoorId}
            onDoorChange={onDoorChange}
            xrEntryContainer={xrEntryRef}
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
            {mode === "3d" && (
              <select
                aria-label="3D 카메라 시점"
                value={cameraMode}
                onChange={(event) =>
                  changeCamera(event.currentTarget.value as DesktopCamera)
                }
              >
                <option value="orbit">둘러보기</option>
                <option value="walk">눈높이 걷기</option>
                <option value="top">위에서 보기</option>
              </select>
            )}
            {walking && (
              <>
                <button
                  type="button"
                  aria-label="앞으로 걷기"
                  title="앞으로 걷기"
                  disabled={!cameraTools}
                  onClick={() => cameraTools?.step(1)}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  aria-label="뒤로 걷기"
                  title="뒤로 걷기"
                  disabled={!cameraTools}
                  onClick={() => cameraTools?.step(-1)}
                >
                  <ArrowDown size={16} />
                </button>
              </>
            )}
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
            {mode === "3d" &&
              !walking &&
              !focusRoom &&
              !!roomModel?.rooms.length && (
                <label className="scene-room-names overview-room-names">
                  <input
                    type="checkbox"
                    aria-label="전체 집 방 이름 표시"
                    checked={showOverviewRoomNames}
                    onChange={(event) =>
                      setShowOverviewRoomNames(event.currentTarget.checked)
                    }
                  />
                  방 이름
                </label>
              )}
            {walking && roomNameToggle}
            {walking && (
              <WalkCameraSettings
                lens={walkLens}
                maxHeightCm={maxHeightCm}
                onChange={setWalkLens}
              />
            )}
            {mode === "2d" && roomModel && (
              <button
                type="button"
                aria-label="벽 치수"
                title="벽 치수"
                aria-pressed={showDimensions}
                onClick={() => setShowDimensions(!showDimensions)}
              >
                <Ruler size={16} />
              </button>
            )}
          </div>
        )}
        {walkMessage && mode === "3d" && (
          <p
            className="viewport-overlay overlay-top-start viewport-hint viewport-walk-notice"
            role="status"
          >
            {walkMessage}
          </p>
        )}
        {!walking &&
          selectedFurniture &&
          selectionActions &&
          !isMobile &&
          mode !== "vr" && (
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
                disabled={selectedFurniture.locked}
                onClick={selectionActions.rotate}
              >
                <RotateCw size={16} aria-hidden="true" />
              </button>
              {selectionActions.hide && (
                <button
                  type="button"
                  aria-label="선택 가구 숨기기"
                  title="편집 보기에서 숨기기"
                  onClick={selectionActions.hide}
                >
                  <EyeOff size={16} aria-hidden />
                </button>
              )}
              <FurnitureMirrorButtons
                compact
                item={selectedFurniture}
                onFlip={selectionActions.flip}
              />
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
            roomNameToggle={roomNameToggle}
            room={project.room}
            focusRoom={focusRoom}
            minimap={minimap}
            entryRef={xrEntryRef}
            guideMode={vrGuideMode}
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
        {!walking && mode !== "vr" && (
          <SnackbarAvoidOverlap>
            <div className="viewport-overlay viewport-cursor-dock">
              <PanOnboarding />
              <div className="viewport-cursor-tools">
                <ToolbarChoice
                  items={cursorTools.map((item) => ({
                    ...item,
                    "aria-describedby": `${hintId}-${item.value}`,
                    shortcut: shortcutText(cursorShortcuts[item.value]),
                  }))}
                  value={tool}
                  onValueChange={setTool}
                  aria-label="커서 도구"
                  renderItem={(item, button) => (
                    <HelpBubbleAnchor
                      open={hintTool === item.value}
                      onOpenChange={(open) => !open && hideToolHint()}
                      title={`${item.label} · ${shortcutText(cursorShortcuts[item.value])}`}
                      description={
                        hints[item.value] +
                        (item.value === "move" && mode === "2d"
                          ? " 도면 가장자리에 가구를 대면 옆방이 보여요."
                          : "") +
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
                        onPointerLeave={(event) =>
                          hideToolHint(event.timeStamp)
                        }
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
              </div>
            </div>
          </SnackbarAvoidOverlap>
        )}
      </div>
      {renderOpen && (
        <Suspense fallback={null}>
          <RenderStudio
            key={project.id}
            editorMode={mode}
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
    </section>
  )
}
