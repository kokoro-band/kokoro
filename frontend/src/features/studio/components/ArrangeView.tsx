import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  IconArrowClockwiseCircularLine,
  IconHouseLine,
  IconPlusLine,
  IconSlider2HorizontalLine,
  IconDot3HorizontalChatbubbleLeftLine,
  IconSquare2StackedLine,
  IconSquareSplitedVerticalLeftLine,
  IconTrashcanLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, BottomSheet, Icon, PrefixIcon } from "@seed-design/react"
import { ResultSection } from "seed-design/ui/result-section"
import { SnackbarAvoidOverlap } from "seed-design/ui/snackbar"
import { ActionableCallout } from "seed-design/ui/callout"

import type { SelectionAction } from "@/features/editing/furniture-edits"
import { Type } from "@/components/kokoro/Type"
import { useShortcut } from "@/features/studio/hooks/useShortcut"
import type { useStudioController } from "@/features/studio/hooks/useStudioController"
import {
  roomAtPoint,
  roomCenter,
  roomForFurniture,
} from "@/features/studio/house-navigation"
import { shortcutText } from "@/features/studio/shortcuts"
import { placementIssues } from "@/features/studio/placement-issues"
import { canDropFurniture } from "../furniture-motion"
import { nudgeDirection } from "@/features/studio/keyboard-nudge"
import type { Furniture, Point2 } from "@/features/studio/types"

import { AssistantPanel } from "./AssistantPanel"
import { FurnitureInspector } from "./FurnitureInspector"
import { FurnitureRoomMenu } from "./FurnitureRoomMenu"
import { FurnitureThumb } from "./FurnitureThumb"
import { HouseMap } from "./HouseMap"
import { PhotoFurnitureDialog } from "./PhotoFurnitureDialog"
import { PlacedFurnitureList } from "./PlacedFurnitureList"
import { PlacementIssueList, PlacementStatus } from "./PlacementIssueList"
import { RoomNavigator, type HouseTab } from "./RoomNavigator"
import { SceneEditor } from "./SceneEditor"

type Studio = ReturnType<typeof useStudioController>
const navigatorClosedKey = "kokoro-arrange-navigator-closed"

function readNavigatorOpen() {
  try {
    return localStorage.getItem(navigatorClosedKey) !== "true"
  } catch {
    return true
  }
}

type MobileSheet = "navigator" | "selection" | "assistant" | "issues" | null

export function ArrangeView({
  studio,
  roomIndex,
  isMobile,
  onRoomChange,
  onOpenStructure,
}: {
  studio: Studio
  roomIndex: number | null
  isMobile: boolean
  onRoomChange: (index: number | null) => void
  onOpenStructure: () => void
}) {
  const [photoOpen, setPhotoOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(() =>
    Boolean(studio.input.trim())
  )
  const [houseTab, setHouseTab] = useState<HouseTab>("rooms")
  const [navigatorOpen, setNavigatorState] = useState(readNavigatorOpen)
  const setNavigatorOpen = (open: boolean) => {
    setNavigatorState(open)
    try {
      if (open) localStorage.removeItem(navigatorClosedKey)
      else localStorage.setItem(navigatorClosedKey, "true")
    } catch {
      // The fold still works for this visit.
    }
  }
  const addPoint = useRef<Point2 | undefined>(undefined)
  const [sheet, setSheet] = useState<MobileSheet>(null)
  const houseRoom = studio.project.room
  const rooms = houseRoom?.rooms ?? []
  const room = roomIndex === null ? null : (rooms[roomIndex] ?? null)
  const busy = studio.busy !== null
  const selectStudioFurniture = studio.selectFurniture
  // RoomScene은 onSelect가 바뀌면 장면을 다시 만들기 때문에 참조를 고정합니다.
  const selectFurniture = useCallback(
    (id: string | null) => {
      if (id) setAssistantOpen(false)
      // 모바일에서는 화면을 가리지 않도록 시트 대신 작은 도구 줄만 보여 줍니다.
      if (isMobile) setSheet(null)
      selectStudioFurniture(id)
    },
    [isMobile, selectStudioFurniture]
  )
  // Scene picks don't open the mobile sheet, so it won't cover a drag.
  const selectSceneFurniture = useCallback(
    (id: string | null, extend?: boolean, preserve?: boolean) => {
      if (id) setAssistantOpen(false)
      selectStudioFurniture(id, extend, preserve)
    },
    [selectStudioFurniture]
  )
  const viewForwardRef = useRef<Point2>([0, -1])
  const assistantInputRef = useRef<HTMLTextAreaElement>(null)
  const navigatorRef = useRef<HTMLElement>(null)
  const selectionPanelRef = useRef<HTMLDivElement>(null)
  const sheetRef = useRef<HTMLDivElement>(null)
  // 모달 시트 밖의 메뉴는 보조기기에서 숨겨지므로 시트 안에 그립니다. 메뉴의
  // 포털은 처음 붙을 때 한 번만 자리를 정하고, 부모의 ref는 자식 효과보다 늦게
  // 붙으므로 시트 요소를 상태로 받은 뒤에야 메뉴를 그립니다.
  const [sheetElement, setSheetElement] = useState<HTMLDivElement | null>(null)
  const sheetMenuContainer = useMemo(
    () => ({ current: sheetElement }),
    [sheetElement]
  )
  const dockPlaceRef = useRef<HTMLButtonElement>(null)
  const selected = studio.selected
  const selectedIds = studio.selectedIds
  const selectedItems = studio.project.furniture.filter((item) =>
    selectedIds.includes(item.id)
  )
  const anyMovable = selectedItems.some((item) => !item.locked)
  const boxSelect = (ids: string[], extend: boolean) => {
    if (ids.length) setAssistantOpen(false)
    studio.selectFurnitureMany(
      extend ? [...new Set([...selectedIds, ...ids])] : ids
    )
  }
  const issues = useMemo(
    () => placementIssues(studio.project),
    [studio.project]
  )
  const selectedIssue = issues.find(
    (issue) => issue.furnitureId === selected?.id
  )
  const selectIssue = (id: string) => {
    onRoomChange(null)
    selectFurniture(id)
  }
  const hasHouse = Boolean(houseRoom && rooms.length > 0)
  const hasSelection = hasHouse && Boolean(selected)

  /** 방을 바꿔도 고른 가구가 새 화면에 보이면 선택을 그대로 둡니다. */
  const changeRoom = (index: number | null, keepSheet = false) => {
    const shown =
      selected &&
      (index === null || roomForFurniture(rooms, selected) === index)
    if (!shown) studio.selectFurniture(null)
    addPoint.current = undefined
    onRoomChange(index)
    if (isMobile && index !== null && !keepSheet) setSheet(null)
  }

  /**
   * 방은 보는 범위일 뿐이라 가구는 벽이 없는 옆방으로도 넘어갑니다. 옮긴 가구가
   * 다른 방에 놓이면 그 방을 보여 주고, 어느 방도 아니면 집 전체를 보여 줍니다.
   */
  const follow = (item: Furniture | null | undefined) => {
    if (!item || roomIndex === null) return
    const index = roomForFurniture(rooms, item)
    if (index !== roomIndex) onRoomChange(index < 0 ? null : index)
  }
  // 끌기와 키보드 이동은 손을 뗀 뒤에 따라갑니다. 옮기는 도중에 방을 바꾸면
  // 장면을 새로 만들면서 끌기가 끊기기 때문입니다.
  const [moveCommits, setMoveCommits] = useState(0)
  const followedCommit = useRef(0)
  const commitStudioPreviewRef = useRef(studio.commitPreview)
  useLayoutEffect(() => {
    commitStudioPreviewRef.current = studio.commitPreview
  }, [studio.commitPreview])
  const keyboardPendingRef = useRef(false)
  const commitMove = useCallback(() => {
    keyboardPendingRef.current = false
    commitStudioPreviewRef.current()
    setMoveCommits((count) => count + 1)
  }, [])
  const commitKeyboardMove = useCallback(() => {
    if (keyboardPendingRef.current) commitMove()
  }, [commitMove])
  useEffect(() => {
    window.addEventListener("blur", commitKeyboardMove)
    return () => {
      window.removeEventListener("blur", commitKeyboardMove)
      commitKeyboardMove()
    }
  }, [commitKeyboardMove])
  // 실행 취소와 다시 실행도 가구를 다른 방으로 되돌릴 수 있어 같이 따라갑니다.
  const undo = () => {
    studio.undo()
    setMoveCommits((count) => count + 1)
  }
  const redo = () => {
    studio.redo()
    setMoveCommits((count) => count + 1)
  }
  useEffect(function followCommittedMove() {
    if (followedCommit.current === moveCommits) return
    followedCommit.current = moveCommits
    // VR에서 출발한 방을 바꾸면 렌더러가 교체되어 헤드셋 세션이 끊깁니다.
    if (studio.mode !== "vr") follow(selected)
  })

  /** 집 전체와 방들을 차례로 돕니다. */
  const stepRoom = (step: number) => {
    const count = rooms.length + 1
    const next = (((roomIndex ?? -1) + 1 + step + count) % count) - 1
    changeRoom(next < 0 ? null : next)
  }

  const nudge = (event: KeyboardEvent, distance: number) => {
    // 3D 화면을 돌려 놓았으면 화면에서 보이는 방향대로 옮깁니다.
    const direction = nudgeDirection(event.code, viewForwardRef.current)
    const anchor = selected?.locked
      ? selectedItems.find((item) => !item.locked)
      : selected
    if (!anchor || !direction) return
    // 벽에 붙은 가구는 0.1 m 눈금 밖에 있으므로 지금 자리에서 그대로 더합니다.
    if (
      studio.moveFurniture(
        anchor.id,
        anchor.x + direction[0] * distance,
        anchor.z + direction[1] * distance,
        false
      )
    )
      keyboardPendingRef.current = true
  }

  const rotate = (degrees: number) => {
    if (!selected) return
    if (selectedIds.length > 1) {
      studio.editSelection(degrees > 0 ? "rotate" : "rotateBack")
      return
    }
    follow(
      studio.updateSelected({
        rotation: (selected.rotation + degrees + 360) % 360,
      })
    )
  }

  /** 입력한 좌표가 벽이나 집 밖이면 가장 가까운 안쪽 자리로 옮기고, 맞췄는지 알려 줍니다. */
  const placeSelected = (update: { x?: number; z?: number }) => {
    if (!selected) return false
    const target = { x: update.x ?? selected.x, z: update.z ?? selected.z }
    const placed = studio.updateSelected(target)
    follow(placed)
    return (
      !!placed &&
      (Math.abs(placed.x - target.x) > 1e-5 ||
        Math.abs(placed.z - target.z) > 1e-5)
    )
  }

  /** 모바일 시트가 닫히면 사라진 버튼 대신 도크의 첫 버튼으로 포커스를 옮깁니다. */
  const focusDock = () => {
    const active = document.activeElement
    if (
      !active ||
      active === document.body ||
      sheetRef.current?.contains(active)
    )
      dockPlaceRef.current?.focus()
  }

  const selectedRoom = selected ? roomForFurniture(rooms, selected) : -1
  const selectedRoomName = rooms.length
    ? (rooms[selectedRoom]?.name ?? "방 밖")
    : undefined
  const moveTargets = rooms.flatMap((entry, index) =>
    index === selectedRoom ? [] : [{ index, name: entry.name }]
  )
  /** 옮긴 방으로 따라가되 선택은 그대로 둡니다. */
  const moveToRoom = (index: number) => {
    const target = rooms[index]
    if (!target || !studio.moveSelectedToRoom(target)) return
    if (roomIndex !== null) onRoomChange(index)
  }

  const deleteSelected = () => {
    if (!selected) return
    const listItems = () =>
      Array.from(
        navigatorRef.current?.querySelectorAll<HTMLElement>(
          "[data-furniture-id]"
        ) ?? []
      )
    const index = listItems().findIndex(
      (item) => item.dataset.furnitureId === selected.id
    )
    studio.deleteSelected()
    if (!anyMovable) return
    if (isMobile) {
      setSheet(null)
      requestAnimationFrame(focusDock)
      return
    }
    // 지운 버튼에 있던 포커스를 목록의 다음 가구로, 목록이 비면 빈 목록의
    // 버튼이나 지금 고른 목록 탭으로 옮깁니다.
    requestAnimationFrame(() => {
      const items = listItems()
      const panel = navigatorRef.current
      const next =
        items[Math.min(Math.max(index, 0), items.length - 1)] ??
        panel?.querySelector<HTMLElement>(".panel-body button") ??
        panel?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      next?.focus()
    })
  }

  const openAssistant = () => {
    if (isMobile) {
      // 시트 안의 입력창은 열릴 때 autoFocus로 포커스를 받습니다.
      setSheet("assistant")
      return
    }
    setAssistantOpen(true)
    requestAnimationFrame(() => assistantInputRef.current?.focus())
  }

  const panelShown = Boolean(selected) || assistantOpen
  const toggleAssistant = () => {
    if (assistantOpen) setAssistantOpen(false)
    else openAssistant()
  }

  useShortcut("nudge", (event) => nudge(event, 0.1), { enabled: hasSelection })
  useShortcut("nudgeFar", (event) => nudge(event, 0.5), {
    enabled: hasSelection,
  })
  // 끌어서 옮길 때처럼 키를 떼면 한 번에 실행 취소 기록으로 남깁니다.
  useShortcut("nudge", commitKeyboardMove, { enabled: hasHouse, keyup: true })
  useShortcut("rotate", () => rotate(90), { enabled: hasSelection })
  useShortcut("rotateBack", () => rotate(-90), { enabled: hasSelection })
  useShortcut("deleteFurniture", deleteSelected, { enabled: hasSelection })
  useShortcut(
    "arrangeEscape",
    () => {
      if (selected) selectFurniture(null)
      else changeRoom(null)
    },
    { enabled: hasHouse && (Boolean(selected) || roomIndex !== null) }
  )
  useShortcut("previousRoom", () => stepRoom(-1), { enabled: hasHouse })
  useShortcut("nextRoom", () => stepRoom(1), { enabled: hasHouse })
  useShortcut(
    "toggleLayers",
    () => {
      const showing = roomIndex === null ? houseTab : studio.leftTab
      if (showing === "placed") {
        if (roomIndex === null) setHouseTab("rooms")
        else studio.setLeftTab("furniture")
        if (isMobile) setSheet(null)
        return
      }
      setNavigatorOpen(true)
      if (roomIndex === null) setHouseTab("placed")
      else studio.setLeftTab("placed")
      if (isMobile) setSheet("navigator")
    },
    { enabled: hasHouse && studio.mode !== "vr" }
  )
  useShortcut("focusAssistant", openAssistant, { enabled: hasHouse })
  useShortcut("toggleNavigator", () => setNavigatorOpen(!navigatorOpen), {
    enabled: hasHouse && !isMobile,
  })

  if (!houseRoom || rooms.length === 0) {
    return (
      <div className="view-empty">
        <ResultSection
          asset={
            <span className="result-asset">
              <Icon svg={<IconHouseLine />} size="x8" />
            </span>
          }
          title="먼저 집 구조를 잡아 주세요"
          description="방을 나누고 나면 방마다 가구를 놓고 2D, 3D, VR로 확인할 수 있어요."
          primaryActionProps={{
            children: "구조 만들기",
            onClick: onOpenStructure,
          }}
        />
      </div>
    )
  }

  const openCatalog = (point?: Point2) => {
    const index = point ? roomAtPoint(rooms, ...point) : roomIndex
    if (index !== roomIndex) changeRoom(index === -1 ? null : index)
    addPoint.current = point
    setHouseTab("furniture")
    studio.setLeftTab("furniture")
    setNavigatorOpen(true)
    if (isMobile) setSheet("navigator")
    else
      requestAnimationFrame(() =>
        navigatorRef.current
          ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
          ?.focus()
      )
  }

  const edit = (action: SelectionAction, point?: Point2, targetId?: string) => {
    const index = point ? roomAtPoint(rooms, ...point) : -1
    const targetRoom = index >= 0 ? rooms[index] : point ? null : room
    studio.editSelection(
      action,
      action === "wall" || action === "roomCenter" ? null : targetRoom,
      point,
      targetId ? [targetId] : undefined
    )
    if ((action === "paste" || action === "duplicate") && roomIndex !== null)
      setMoveCommits((count) => count + 1)
  }

  const addFurniture = (source: string | Furniture, variantId?: string) => {
    setAssistantOpen(false)
    const added = studio.addFurniture(
      source,
      addPoint.current ?? (room ? roomCenter(room) : undefined),
      room,
      variantId
    )
    addPoint.current = undefined
    if (!added) return false
    // 방금 놓은 가구를 화면에서 바로 보고 옮길 수 있게 시트를 닫습니다.
    if (isMobile) setSheet(null)
    return true
  }

  const send = (text: string) => {
    // SEED returns focus to this input when the command review closes.
    assistantInputRef.current?.focus()
    studio.sendMessage(text, room?.polygon)
  }

  const placed = (
    <PlacedFurnitureList
      project={studio.project}
      visibleProject={studio.visibleProject}
      roomIndex={roomIndex}
      selectedIds={selectedIds}
      issues={issues}
      onSelect={(id, extend) => {
        selectSceneFurniture(id, extend)
        if (isMobile) setSheet(null)
      }}
      onVisibility={studio.toggleFurnitureVisibility}
      onLock={(id, locked) =>
        studio.editSelection(locked ? "lock" : "unlock", null, undefined, [id])
      }
    />
  )

  const issueProps = {
    furniture: studio.project.furniture,
    issues,
    rooms,
    roomIndex,
    selectedId: studio.selectedId,
    onSelect: (id: string) => {
      selectIssue(id)
      if (isMobile) setSheet("selection")
    },
  }
  const issueList = <PlacementIssueList {...issueProps} />

  const navigator = (
    <RoomNavigator
      project={studio.project}
      roomIndex={roomIndex}
      tab={studio.leftTab}
      houseTab={houseTab}
      category={studio.category}
      onRoomChange={changeRoom}
      onTabChange={studio.setLeftTab}
      onHouseTabChange={setHouseTab}
      onCategoryChange={studio.setCategory}
      onSetFinish={studio.setFinish}
      onAddFurniture={addFurniture}
      onAddFromPhoto={() => setPhotoOpen(true)}
      allowCatalogDrag={!isMobile && studio.mode !== "vr"}
      placed={placed}
    />
  )

  const selection = selected ? (
    <FurnitureInspector
      key={selected.id}
      selected={selected}
      selection={selectedItems}
      canUngroup={studio.canUngroup}
      onEdit={edit}
      issue={selectedIssue?.reason}
      bounds={studio.roomBounds}
      onPlace={placeSelected}
      onPreview={(update) => studio.previewSelected(update)}
      onCommitPreview={commitMove}
      onDuplicate={studio.duplicateSelected}
      onArray={studio.arraySelected}
      onDelete={deleteSelected}
      roomName={selectedRoomName}
      moveTargets={isMobile && !sheetElement ? [] : moveTargets}
      onMoveToRoom={moveToRoom}
      menuContainer={isMobile ? sheetMenuContainer : undefined}
      onClose={isMobile ? undefined : () => selectFurniture(null)}
    />
  ) : null

  const assistant = (
    <AssistantPanel
      messages={studio.messages}
      input={studio.input}
      roomName={room?.name ?? null}
      chatBusy={studio.busy === "chat"}
      busy={busy}
      engine={studio.assistantEngine}
      browserAiStatus={studio.browserAiStatus}
      onEngineChange={studio.setAssistantEngine}
      onStopAi={studio.stopBrowserAi}
      onInputChange={studio.setInput}
      onSend={send}
      inputRef={assistantInputRef}
      autoFocus={isMobile}
    />
  )

  const scene = (
    <SceneEditor
      key={studio.project.id}
      project={studio.visibleProject}
      focusRoom={room}
      selectedId={studio.selectedId}
      selectionActions={{
        rotate: () => rotate(90),
        duplicate: studio.duplicateSelected,
      }}
      selectedIds={selectedIds}
      canPaste={studio.canPaste}
      canUngroup={studio.canUngroup}
      onEdit={edit}
      onCatalog={openCatalog}
      onBoxSelect={boxSelect}
      mode={studio.mode}
      isMobile={isMobile}
      canUndo={studio.canUndo}
      canRedo={studio.canRedo}
      onModeChange={studio.setMode}
      onUndo={undo}
      onRedo={redo}
      onFullscreenError={studio.reportFullscreenError}
      onSelect={selectSceneFurniture}
      catalogPlacement={
        !isMobile && studio.mode !== "vr"
          ? {
              canPlace: (item) => canDropFurniture(studio.project, item, room),
              place: (item) => {
                studio.dropFurniture(item, room)
              },
            }
          : undefined
      }
      onEnterRoom={changeRoom}
      onShowHouse={() => changeRoom(null)}
      viewForwardRef={viewForwardRef}
      onMove={studio.moveFurniture}
      onMoveEnd={commitMove}
      onConstrainPose={studio.constrainPose}
      onPlace={studio.placeFurniture}
      ghostFloors={studio.ghostFloors}
      {...(!isMobile && {
        leadingControls: (
          <ActionButton
            variant="ghost"
            size="small"
            layout="iconOnly"
            aria-label={
              navigatorOpen ? "방과 가구 패널 접기" : "방과 가구 패널 펼치기"
            }
            title={`${navigatorOpen ? "방과 가구 패널 접기" : "방과 가구 패널 펼치기"} (${shortcutText("toggleNavigator")})`}
            aria-expanded={navigatorOpen}
            aria-controls="arrange-navigator"
            onClick={() => setNavigatorOpen(!navigatorOpen)}
          >
            <Icon svg={<IconSquareSplitedVerticalLeftLine />} size="x5" />
          </ActionButton>
        ),
        status: <PlacementStatus {...issueProps} />,
        trailingControls: (
          <ActionButton
            variant="ghost"
            size="small"
            aria-pressed={assistantOpen}
            title={`AI 배치 (${shortcutText("focusAssistant")})`}
            onClick={toggleAssistant}
          >
            <PrefixIcon svg={<IconDot3HorizontalChatbubbleLeftLine />} />
            AI 배치
          </ActionButton>
        ),
      })}
      minimap={
        <HouseMap
          room={houseRoom}
          furniture={studio.visibleProject.furniture}
          selectedRoom={roomIndex}
          onEnter={changeRoom}
          compact
          keyboardAccessible={isMobile || studio.mode === "vr"}
        />
      }
    />
  )

  const photoDialog = (
    <PhotoFurnitureDialog
      open={photoOpen}
      onOpenChange={setPhotoOpen}
      onAdd={addFurniture}
    />
  )

  if (isMobile) {
    const sheetTitle =
      sheet === "navigator"
        ? room
          ? `${room.name}에 가구 놓기`
          : "방과 가구"
        : sheet === "assistant"
          ? "AI 배치"
          : sheet === "issues"
            ? "배치 확인"
            : "선택한 가구"
    return (
      <div className="arrange arrange-mobile">
        {issues.length > 0 && (
          <ActionableCallout
            tone="critical"
            className="placement-mobile-notice"
            title={`배치 확인 필요 ${issues.length}개`}
            description="가구를 골라 위치를 수정하세요."
            onClick={() => setSheet("issues")}
          />
        )}
        {scene}
        {selected && sheet !== "selection" && (
          <SnackbarAvoidOverlap>
            <section
              className="selection-bar"
              aria-label="선택한 가구 빠른 도구"
            >
              <button
                type="button"
                className="selection-bar-identity"
                aria-label={`${selected.name} 자세히`}
                aria-description={selectedRoomName ?? selected.category}
                onClick={() => setSheet("selection")}
              >
                <FurnitureThumb
                  catalogId={selected.catalogId}
                  category={selected.category}
                  color={selected.color}
                />
                <span className="selection-bar-name">
                  <Type variant="label" maxLines={1} title={selected.name}>
                    {selected.name}
                  </Type>
                  <Type variant="caption" maxLines={1}>
                    {selectedRoomName ?? selected.category}
                  </Type>
                </span>
              </button>
              <ActionButton
                variant="ghost"
                size="small"
                layout="iconOnly"
                aria-label="가구 복사"
                onClick={studio.duplicateSelected}
              >
                <Icon svg={<IconSquare2StackedLine />} size="x5" />
              </ActionButton>
              {!selected.locked && moveTargets.length > 0 && (
                <FurnitureRoomMenu
                  targets={moveTargets}
                  onMove={moveToRoom}
                  compact
                />
              )}
              <ActionButton
                variant="ghost"
                size="small"
                layout="iconOnly"
                aria-label="90도 돌리기"
                disabled={!anyMovable}
                onClick={() => rotate(90)}
              >
                <Icon svg={<IconArrowClockwiseCircularLine />} size="x5" />
              </ActionButton>
              <ActionButton
                variant="ghost"
                size="small"
                layout="iconOnly"
                color="fg.critical"
                aria-label="가구 빼기"
                disabled={!anyMovable}
                onClick={deleteSelected}
              >
                <Icon svg={<IconTrashcanLine />} size="x5" />
              </ActionButton>
              <ActionButton
                variant="ghost"
                size="small"
                layout="iconOnly"
                aria-label="선택 해제"
                onClick={() => selectFurniture(null)}
              >
                <Icon svg={<IconXmarkLine />} size="x5" />
              </ActionButton>
            </section>
          </SnackbarAvoidOverlap>
        )}
        <SnackbarAvoidOverlap>
          <nav className="mobile-dock" aria-label="배치 도구">
            <ActionButton
              ref={dockPlaceRef}
              variant="neutralWeak"
              size="medium"
              onClick={() => setSheet("navigator")}
            >
              <PrefixIcon svg={room ? <IconPlusLine /> : <IconHouseLine />} />
              {room ? "가구 놓기" : "방과 가구"}
            </ActionButton>
            <ActionButton
              variant="neutralWeak"
              size="medium"
              onClick={openAssistant}
            >
              <PrefixIcon svg={<IconDot3HorizontalChatbubbleLeftLine />} />
              AI 배치
            </ActionButton>
            {selected && (
              <ActionButton
                variant="neutralWeak"
                size="medium"
                onClick={() => setSheet("selection")}
              >
                <PrefixIcon svg={<IconSlider2HorizontalLine />} />
                선택한 가구
              </ActionButton>
            )}
          </nav>
        </SnackbarAvoidOverlap>
        <BottomSheet.Root
          open={sheet !== null && !studio.conflict?.open}
          modal={!studio.commandReview}
          onOpenChange={(open) => {
            if (!open) setSheet(null)
          }}
          onAnimationEnd={(open) => {
            if (!open && !studio.conflict?.open) focusDock()
          }}
        >
          <BottomSheet.Backdrop />
          <BottomSheet.Positioner>
            <BottomSheet.Content
              ref={(node) => {
                sheetRef.current = node
                setSheetElement(node)
              }}
              className="mobile-sheet"
            >
              <BottomSheet.Header>
                <BottomSheet.Title>{sheetTitle}</BottomSheet.Title>
                <BottomSheet.CloseButton aria-label="닫기">
                  <Icon svg={<IconXmarkLine />} size="x5" />
                </BottomSheet.CloseButton>
              </BottomSheet.Header>
              <BottomSheet.Body
                className="mobile-sheet-body"
                // 방과 가구 및 AI 배치는 같은 높이로 열어 화면 위쪽을 남기고,
                // 선택한 가구는 내용만큼 열되 화면을 넘으면 본문을 스크롤합니다.
                height={sheet === "selection" ? undefined : "56dvh"}
                maxHeight={sheet === "selection" ? "72dvh" : "56dvh"}
              >
                {sheet === "navigator" && navigator}
                {sheet === "issues" && issueList}
                {sheet === "assistant" && assistant}
                {sheet === "selection" && (
                  <div className="panel">
                    <div className="panel-body">{selection}</div>
                  </div>
                )}
              </BottomSheet.Body>
            </BottomSheet.Content>
          </BottomSheet.Positioner>
        </BottomSheet.Root>
        {photoDialog}
      </div>
    )
  }

  return (
    <div className="arrange" data-navigator={navigatorOpen ? "open" : "closed"}>
      <aside
        ref={navigatorRef}
        id="arrange-navigator"
        className="arrange-navigator"
        aria-label="방과 가구"
        hidden={!navigatorOpen}
      >
        {navigator}
      </aside>
      <div
        className="arrange-stage"
        data-panel={panelShown ? "open" : undefined}
      >
        {scene}
        {panelShown && (
          <aside className="arrange-panel" aria-label="편집 도구">
            {assistantOpen ? (
              <>
                <header className="arrange-panel-head">
                  <Icon
                    svg={<IconDot3HorizontalChatbubbleLeftLine />}
                    size="x4"
                  />
                  <Type variant="label" as="h2">
                    AI 배치
                  </Type>
                  <ActionButton
                    variant="ghost"
                    size="small"
                    layout="iconOnly"
                    aria-label="AI 배치 닫기"
                    onClick={() => setAssistantOpen(false)}
                  >
                    <Icon svg={<IconXmarkLine />} size="x4" />
                  </ActionButton>
                </header>
                <div className="inspector-panel">{assistant}</div>
              </>
            ) : (
              <div
                className="inspector-panel"
                ref={selectionPanelRef}
                tabIndex={-1}
              >
                {selection}
              </div>
            )}
          </aside>
        )}
      </div>
      {photoDialog}
    </div>
  )
}
