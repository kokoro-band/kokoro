import { roomMoveTargets } from "../floor-furniture"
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
  IconSparkle2Line,
  IconSquare2StackedLine,
  IconTrashcanLine,
  IconXmarkLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, BottomSheet, Icon, PrefixIcon } from "@seed-design/react"
import { ResultSection } from "seed-design/ui/result-section"
import { SnackbarAvoidOverlap } from "seed-design/ui/snackbar"
import {
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from "seed-design/ui/tabs"

import { Type } from "@/components/kokoro/Type"
import { useShortcut } from "@/features/studio/hooks/useShortcut"
import type { useStudioController } from "@/features/studio/hooks/useStudioController"
import {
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
import { FurnitureShortcuts } from "./FurnitureShortcuts"
import { HouseMap } from "./HouseMap"
import { PhotoFurnitureDialog } from "./PhotoFurnitureDialog"
import { RoomNavigator } from "./RoomNavigator"
import { SceneEditor } from "./SceneEditor"

type Studio = ReturnType<typeof useStudioController>
type InspectorTab = "selection" | "assistant"
type MobileSheet = "navigator" | "selection" | "assistant" | null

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
  const viewProject = useMemo(
    () =>
      studio.hiddenFurniture.size
        ? {
            ...studio.project,
            furniture: studio.project.furniture.filter(
              (item) => !studio.hiddenFurniture.has(item.id)
            ),
          }
        : studio.project,
    [studio.project, studio.hiddenFurniture]
  )

  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("selection")
  const [photoOpen, setPhotoOpen] = useState(false)
  const [sheet, setSheet] = useState<MobileSheet>(null)
  const houseRoom = studio.project.room
  const rooms = houseRoom?.rooms ?? []
  const room = roomIndex === null ? null : (rooms[roomIndex] ?? null)
  const busy = studio.busy !== null
  const selectStudioFurniture = studio.selectFurniture
  // RoomScene은 onSelect가 바뀌면 장면을 다시 만들기 때문에 참조를 고정합니다.
  const selectFurniture = useCallback(
    (id: string | null) => {
      if (id) setInspectorTab("selection")
      // 모바일에서는 화면을 가리지 않도록 시트 대신 작은 도구 줄만 보여 줍니다.
      if (isMobile) setSheet(null)
      selectStudioFurniture(id)
    },
    [isMobile, selectStudioFurniture]
  )
  // Scene picks don't open the mobile sheet, so it won't cover a drag.
  const selectSceneFurniture = useCallback(
    (id: string | null) => {
      if (id) setInspectorTab("selection")
      selectStudioFurniture(id)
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
  const copyRoomButton = useRef<HTMLButtonElement>(null)
  const dockPlaceRef = useRef<HTMLButtonElement>(null)
  const selected = studio.selected
  const issues = useMemo(
    () => placementIssues(studio.project),
    [studio.project]
  )
  const selectedIssue = issues.find(
    (issue) => issue.furnitureId === selected?.id
  )
  const selectIssue = (id: string) => {
    if (studio.hiddenFurniture.has(id) && !studio.setFurnitureHidden(id, false))
      return
    onRoomChange(null)
    selectFurniture(id)
  }
  const hasHouse = Boolean(houseRoom && rooms.length > 0)
  const hasSelection = hasHouse && Boolean(selected)

  /** 방을 바꿔도 고른 가구가 새 화면에 보이면 선택을 그대로 둡니다. */
  const changeRoom = (index: number | null) => {
    const shown =
      selected &&
      (index === null || roomForFurniture(rooms, selected) === index)
    if (!shown) studio.selectFurniture(null)
    onRoomChange(index)
    if (isMobile && index !== null) setSheet(null)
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
    if (!selected || !direction) return
    // 벽에 붙은 가구는 0.1 m 눈금 밖에 있으므로 지금 자리에서 그대로 더합니다.
    if (
      studio.previewSelected({
        x: selected.x + direction[0] * distance,
        z: selected.z + direction[1] * distance,
      })
    )
      keyboardPendingRef.current = true
  }

  const rotate = (degrees: number) => {
    if (!selected) return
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
  const moveTargets = roomMoveTargets(studio.project, selectedRoom)
  const copyTargets = moveTargets.filter(
    (target) => target.floorId === studio.activeFloorId
  )
  const copyToRoom = (index: number) => {
    const target = moveTargets[index]
    if (!target || target.floorId !== studio.activeFloorId) return
    if (!studio.copySelectedToRoom(target.roomIndex)) return
    if (roomIndex !== null) onRoomChange(target.roomIndex)
    requestAnimationFrame(() =>
      copyRoomButton.current?.focus({ preventScroll: true })
    )
  }
  const moveToRoom = (index: number) => {
    const target = moveTargets[index]
    if (!target) return
    if (target.floorId !== studio.activeFloorId) {
      void studio.moveSelectedToFloor(target.floorId, target.roomIndex)
      return
    }
    const room = rooms[target.roomIndex]
    if (!room || !studio.moveSelectedToRoom(room)) return
    if (roomIndex !== null) onRoomChange(target.roomIndex)
  }

  const deleteSelected = () => {
    if (!selected || selected.locked) return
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
    setInspectorTab("assistant")
    requestAnimationFrame(() => assistantInputRef.current?.focus())
  }

  useShortcut("nudge", (event) => nudge(event, 0.1), { enabled: hasSelection })
  useShortcut("nudgeFar", (event) => nudge(event, 0.5), {
    enabled: hasSelection,
  })
  // 끌어서 옮길 때처럼 키를 떼면 한 번에 실행 취소 기록으로 남깁니다.
  useShortcut("nudge", commitKeyboardMove, { enabled: hasHouse, keyup: true })
  useShortcut("rotate", () => rotate(90), { enabled: hasSelection })
  useShortcut("rotateBack", () => rotate(-90), { enabled: hasSelection })
  useShortcut("duplicateFurniture", studio.duplicateSelected, {
    enabled: hasSelection,
  })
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
  useShortcut("focusAssistant", openAssistant, { enabled: hasHouse })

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

  const addFurniture = (source: string | Furniture) => {
    if (!studio.addFurniture(source, room ? roomCenter(room) : undefined, room))
      return false
    setInspectorTab("selection")
    // 방금 놓은 가구를 화면에서 바로 보고 옮길 수 있게 시트를 닫습니다.
    if (isMobile) setSheet(null)
    return true
  }

  const send = (text: string) => {
    // SEED returns focus to this input when the command review closes.
    assistantInputRef.current?.focus()
    studio.sendMessage(text, room?.polygon)
  }

  function hideSelected() {
    if (!selected || !studio.setFurnitureHidden(selected.id, true)) return
    studio.setLeftTab("placed")
    if (isMobile) setSheet("navigator")
  }

  const navigator = (
    <RoomNavigator
      project={studio.project}
      roomIndex={roomIndex}
      tab={studio.leftTab}
      category={studio.category}
      selectedId={studio.selectedId}
      onRoomChange={changeRoom}
      onTabChange={studio.setLeftTab}
      onCategoryChange={studio.setCategory}
      onSetFinish={studio.setPaletteFinish}
      onImportFinishes={studio.importLocalFinishes}
      onAddFurniture={addFurniture}
      onAddFromPhoto={() => setPhotoOpen(true)}
      allowCatalogDrag={!isMobile && studio.mode !== "vr"}
      onSelectFurniture={selectFurniture}
      hidden={studio.hiddenFurniture}
      onShowFurniture={(id) => studio.setFurnitureHidden(id, false)}
      issues={issues}
      onSelectIssue={selectIssue}
    />
  )

  const selection = selected ? (
    <FurnitureInspector
      key={selected.id}
      selected={selected}
      issue={selectedIssue?.reason}
      bounds={studio.roomBounds}
      onEditPhotoFurniture={studio.editSelectedPhotoFurniture}
      onPlace={placeSelected}
      onPreview={(update) => studio.previewSelected(update)}
      onCommitPreview={commitMove}
      onDuplicate={studio.duplicateSelected}
      onFlip={studio.flipSelected}
      onKallaxColorChange={studio.changeSelectedKallaxColor}
      onArray={studio.arraySelected}
      onDelete={deleteSelected}
      onToggleLock={studio.toggleSelectedLock}
      onHide={hideSelected}
      roomName={selectedRoomName}
      moveTargets={isMobile && !sheetElement ? [] : moveTargets}
      onMoveToRoom={moveToRoom}
      copyTargets={isMobile && !sheetElement ? [] : copyTargets}
      onCopyToRoom={copyToRoom}
      copyRoomButton={copyRoomButton}
      menuContainer={isMobile ? sheetMenuContainer : undefined}
      onClose={isMobile ? undefined : () => selectFurniture(null)}
    />
  ) : (
    <div className="inspector-empty">
      <Type variant="heading" as="p">
        가구를 골라 보세요
      </Type>
      <Type variant="description" as="p">
        화면이나 목록에서 가구를 누르면 여기서 위치와 방향을 바꿀 수 있어요.
      </Type>
      {!isMobile && (
        <FurnitureShortcuts
          key={roomIndex ?? "house"}
          items={viewProject.furniture}
          rooms={rooms}
          roomIndex={roomIndex}
          onSelect={(id) => {
            selectionPanelRef.current?.focus()
            selectFurniture(id)
          }}
        />
      )}
      <details className="inspector-help">
        <summary>
          <Type variant="label">편집 단축키</Type>
        </summary>
        <ul className="inspector-tips">
          <li>
            <Type variant="description">
              2번 가구 이동 도구로 끌어서 옮겨요.
            </Type>
          </li>
          <li>
            <Type variant="description">
              {shortcutText("undo")}로 방금 한 일을 되돌릴 수 있어요.
            </Type>
          </li>
          <li>
            <Type variant="description">
              {shortcutText("guide")}를 누르면 단축키를 모두 볼 수 있어요.
            </Type>
          </li>
        </ul>
      </details>
    </div>
  )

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
      project={viewProject}
      focusRoom={room}
      placementNotice={
        isMobile && issues.length > 0 ? (
          <button
            type="button"
            className="placement-mobile-notice"
            aria-label={`배치 확인 필요 ${issues.length}개`}
            onClick={() => setSheet("navigator")}
          >
            배치 확인 {issues.length}
          </button>
        ) : undefined
      }
      selectedId={studio.selectedId}
      selectionActions={{
        rotate: () => rotate(90),
        duplicate: studio.duplicateSelected,
        flip: studio.flipSelected,
        hide: hideSelected,
      }}
      mode={studio.mode}
      isMobile={isMobile}
      canUndo={studio.canUndo}
      canRedo={studio.canRedo}
      onModeChange={studio.setMode}
      onUndo={undo}
      onRedo={redo}
      onFullscreenError={studio.reportFullscreenError}
      onSelect={selectSceneFurniture}
      onDropFinish={
        !isMobile && studio.mode !== "vr" ? studio.setFinish : undefined
      }
      catalogPlacement={
        !isMobile && studio.mode !== "vr"
          ? {
              canPlace: (item) => canDropFurniture(studio.project, item, room),
              place: (item) => {
                if (studio.dropFurniture(item, room))
                  setInspectorTab("selection")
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
      minimap={
        <HouseMap
          room={houseRoom}
          furniture={viewProject.furniture}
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
          : "선택한 가구"
    return (
      <div className="arrange arrange-mobile">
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
                    {selected.locked ? " (잠김)" : ""}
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
                  onChoose={moveToRoom}
                  compact
                />
              )}
              <ActionButton
                variant="ghost"
                size="small"
                layout="iconOnly"
                disabled={selected.locked}
                aria-label="90도 돌리기"
                onClick={() => rotate(90)}
              >
                <Icon svg={<IconArrowClockwiseCircularLine />} size="x5" />
              </ActionButton>
              <ActionButton
                variant="ghost"
                size="small"
                layout="iconOnly"
                color="fg.critical"
                disabled={selected.locked}
                aria-label="가구 빼기"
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
              <PrefixIcon svg={<IconSparkle2Line />} />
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
          modal={!studio.commandReview && !photoOpen}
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
    <div className="arrange">
      <aside
        ref={navigatorRef}
        className="arrange-navigator"
        aria-label="방과 가구"
      >
        {navigator}
      </aside>
      {scene}
      <aside className="arrange-inspector" aria-label="편집 도구">
        <TabsRoot
          className="inspector-tabs"
          value={inspectorTab}
          onValueChange={(value) => setInspectorTab(value as InspectorTab)}
          triggerLayout="fill"
          size="small"
        >
          <TabsList aria-label="편집 도구">
            <TabsTrigger value="selection">선택한 가구</TabsTrigger>
            <TabsTrigger value="assistant">AI 배치</TabsTrigger>
          </TabsList>
          <TabsContent
            value="selection"
            className="inspector-panel"
            ref={selectionPanelRef}
            tabIndex={-1}
          >
            {selection}
          </TabsContent>
          <TabsContent value="assistant" className="inspector-panel">
            {assistant}
          </TabsContent>
        </TabsRoot>
      </aside>
      {photoDialog}
    </div>
  )
}
