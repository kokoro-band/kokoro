import {
  roomCenter,
  roomForFurniture,
} from "./features/studio/house-navigation"
import { FurnitureShop } from "./features/studio/components/FurnitureShop"
import { FloorManager } from "./features/studio/components/FloorManager"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import {
  Snackbar,
  SnackbarProvider,
  useSnackbarAdapter,
} from "seed-design/ui/snackbar"

import { AppBar, type StudioView } from "@/features/studio/components/AppBar"
import { ArrangeView } from "@/features/studio/components/ArrangeView"
import { CommandReviewDialog } from "@/features/studio/components/CommandReviewDialog"
import { FloorPlanDialog } from "@/features/studio/components/FloorPlanDialog"
import {
  ProjectManagerDialog,
  type ProjectManagerMode,
} from "@/features/studio/components/ProjectManagerDialog"
import { NewProjectDialog } from "@/features/studio/components/NewProjectDialog"
import { ProjectStartup } from "@/features/studio/components/ProjectStartup"
import { ProjectConflictDialog } from "@/features/studio/components/ProjectConflictDialog"
import { ShortcutGuide } from "@/features/studio/components/ShortcutGuide"
import { StructureView } from "@/features/studio/components/StructureView"
import { SummaryView } from "@/features/studio/components/SummaryView"
import {
  useStudioController,
  type Notice,
} from "@/features/studio/hooks/useStudioController"
import { useShortcut } from "@/features/studio/hooks/useShortcut"
import { isServerMode } from "@/features/studio/project-api"
import {
  authRequired,
  currentSession,
  logout,
  subscribeSession,
} from "@/lib/auth"
import { useMediaQuery } from "@/lib/use-media-query"

export default function App() {
  return (
    <SnackbarProvider>
      <Studio />
    </SnackbarProvider>
  )
}

/** Sends controller notices to the SEED Snackbar queue. */
function NoticeSnackbar({
  notice,
  onShown,
  onRetrySave,
  onRestoreSaved,
}: {
  notice: Notice | null
  onShown: () => void
  onRetrySave: (noticeId: number) => void
  onRestoreSaved: (noticeId: number) => void
}) {
  const adapter = useSnackbarAdapter()
  const retryRef = useRef(onRetrySave)
  const restoreRef = useRef(onRestoreSaved)
  useEffect(
    function synchronizeNoticeActions() {
      retryRef.current = onRetrySave
      restoreRef.current = onRestoreSaved
    },
    [onRetrySave, onRestoreSaved]
  )
  useEffect(
    function enqueueNoticeSnackbar() {
      if (!notice) return
      const saveActions = {
        retrySave: {
          actionLabel: "다시 저장",
          onAction: () => retryRef.current(notice.id),
        },
        restoreSaved: {
          actionLabel: "되돌리기",
          onAction: () => restoreRef.current(notice.id),
        },
      }
      const action =
        typeof notice.action === "object"
          ? { actionLabel: "다시 열기", onAction: notice.action.retry }
          : notice.action && saveActions[notice.action]
      adapter.create({
        render: () => (
          <Snackbar variant={notice.tone} message={notice.text} {...action} />
        ),
      })
      onShown()
    },
    [adapter, notice, onShown]
  )
  return null
}

function Studio() {
  const studio = useStudioController()
  const signedIn = Boolean(
    useSyncExternalStore(subscribeSession, currentSession)
  )
  const uploadRef = useRef<HTMLInputElement>(null)
  const compactArrange = useMediaQuery("(max-width: 1023px)")
  const hasRooms = Boolean(studio.project.room?.rooms?.length)
  const [view, setView] = useState<StudioView>(() =>
    hasRooms ? "arrange" : "structure"
  )
  const [shopVisited, setShopVisited] = useState(false)
  const returningFromShop = useRef(false)
  const focusArrangeAfterShop = useCallback(
    (workspace: HTMLDivElement | null) => {
      if (!workspace || !returningFromShop.current) return
      returningFromShop.current = false
      const activeControl =
        workspace.querySelector<HTMLButtonElement>(
          '[aria-label="보기 방식"] [role="radio"][aria-checked="true"]'
        ) ?? workspace.querySelector<HTMLButtonElement>(".view-empty button")
      activeControl?.focus({ preventScroll: true })
    },
    []
  )
  const [roomIndex, setRoomIndex] = useState<number | null>(null)
  const [structureDirty, setStructureDirty] = useState(false)
  const [manager, setManager] = useState<ProjectManagerMode | null>(null)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [floorPlanOpen, setFloorPlanOpen] = useState(false)
  const [applying, setApplying] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const ready = studio.projectLoad.status === "ready"

  useShortcut("guide", () => setGuideOpen(true))
  useShortcut("viewStructure", () => setView("structure"), { enabled: ready })
  useShortcut("viewArrange", () => setView("arrange"), { enabled: ready })
  useShortcut("viewSummary", () => setView("summary"), { enabled: ready })
  // The structure editor owns saving because its unsaved draft is separate.
  useShortcut("save", studio.saveProject, {
    enabled: ready && view !== "structure",
  })

  // Restart the structure editor when the saved structure changes.
  const structureKey = useMemo(
    () =>
      `${studio.project.id}:${studio.editorEpoch}:${JSON.stringify(studio.project.room ?? null)}`,
    [studio.project.id, studio.project.room, studio.editorEpoch]
  )

  const [lastFloor, setLastFloor] = useState(studio.activeFloorId)
  if (lastFloor !== studio.activeFloorId) {
    setLastFloor(studio.activeFloorId)
    const room = studio.selected
      ? roomForFurniture(studio.project.room?.rooms ?? [], studio.selected)
      : -1
    setRoomIndex(room < 0 ? null : room)
  }
  const enterRoom = (index: number) => {
    studio.selectFurniture(null)
    setRoomIndex(index)
    setView("arrange")
  }

  const changeShopRoom = (index: number | null) => {
    if (
      index !== null &&
      studio.selected &&
      roomForFurniture(studio.project.room?.rooms ?? [], studio.selected) !==
        index
    ) {
      studio.selectFurniture(null)
    }
    setRoomIndex(index)
  }

  const resetNavigation = (next: StudioView) => {
    setRoomIndex(null)
    setView(next)
  }

  const openTarget = (target: "sample" | "create") => {
    if (target === "create") {
      setNewProjectOpen(true)
      return
    }
    studio.openSampleProject(() => resetNavigation("arrange"))
  }
  const signOut = () => {
    if (
      studio.dirty &&
      !window.confirm("저장하지 않은 변경이 있어요. 그래도 로그아웃할까요?")
    )
      return
    logout()
  }

  return (
    <div className="studio-app">
      <AppBar
        projectName={studio.project.name}
        floorControl={
          <FloorManager
            floors={studio.floors}
            activeFloorId={studio.activeFloorId}
            disabled={studio.floorChanging}
            onSelect={studio.selectFloor}
            onAdd={studio.addFloor}
            onRename={studio.renameFloor}
            onMove={studio.moveFloor}
            onDelete={studio.deleteFloor}
            onHeightChange={studio.setFloorHeight}
          />
        }
        view={view}
        structureDirty={structureDirty && view !== "structure"}
        showViews={ready}
        dirty={studio.dirty}
        saving={studio.saving}
        saveFailed={studio.saveFailed}
        saveRejected={studio.saveRejected}
        saveConflict={Boolean(studio.conflict)}
        onReviewConflict={studio.reviewConflict}
        saveBusy={studio.busy === "save"}
        onViewChange={(next) => {
          if (next === "shop") setShopVisited(true)
          setView(next)
        }}
        onSave={studio.saveProject}
        onRestoreSaved={() => studio.restoreSavedProject()}
        onCreateProject={() => openTarget("create")}
        // The server sample belongs to the local owner, so signed-in accounts cannot open it.
        onOpenSample={
          authRequired && isServerMode ? undefined : () => openTarget("sample")
        }
        onManageProjects={setManager}
        onOpenFloorPlan={() => setFloorPlanOpen(true)}
        onExport={studio.exportProject}
        onOpenShortcuts={() => setGuideOpen(true)}
        onLogout={authRequired && signedIn ? signOut : undefined}
      />
      <main
        id="workspace"
        className="workspace"
        tabIndex={-1}
        inert={studio.floorChanging}
      >
        {!ready ? (
          <ProjectStartup
            state={studio.projectLoad}
            onRetry={studio.retryProjectLoad}
            onProjects={isServerMode ? () => setManager("list") : undefined}
            onCreate={() => setNewProjectOpen(true)}
            onLogout={authRequired && signedIn ? signOut : undefined}
          />
        ) : (
          <>
            <div className="workspace-view" hidden={view !== "structure"}>
              <StructureView
                key={structureKey}
                room={studio.project.room}
                active={view === "structure"}
                saving={
                  applying ||
                  studio.editingLocked ||
                  studio.conflict?.status === "applying"
                }
                onDirtyChange={setStructureDirty}
                onDraftChange={studio.rememberRoomDraft}
                onCreateFromPlan={
                  studio.project.room ||
                  studio.floors.length > 1 ||
                  studio.project.furniture.length
                    ? async (name, room) => {
                        const created = await studio.createProject(name, room)
                        if (created) resetNavigation("arrange")
                        return created
                      }
                    : undefined
                }
                onApply={(nextRoom) => {
                  setApplying(true)
                  void studio.applyRoom(nextRoom).then((saved) => {
                    setApplying(false)
                    if (saved) resetNavigation("arrange")
                  })
                }}
              />
            </div>
            {view === "arrange" && (
              <div className="workspace-view" ref={focusArrangeAfterShop}>
                <ArrangeView
                  studio={studio}
                  roomIndex={roomIndex}
                  isMobile={compactArrange}
                  onRoomChange={setRoomIndex}
                  onOpenStructure={() => setView("structure")}
                />
              </div>
            )}
            {shopVisited && (
              <div
                className="workspace-view workspace-scroll"
                hidden={view !== "shop"}
              >
                <FurnitureShop
                  key={studio.project.id}
                  rooms={studio.project.room?.rooms ?? []}
                  roomIndex={roomIndex}
                  onRoomChange={changeShopRoom}
                  floorName={
                    studio.floors.find(
                      (floor) => floor.id === studio.activeFloorId
                    )?.name ?? ""
                  }
                  onAdd={(id, room) =>
                    studio.addFurniture(id, roomCenter(room), room)
                  }
                  onOpenStructure={() => setView("structure")}
                  onArrange={() => {
                    returningFromShop.current = true
                    setView("arrange")
                  }}
                  canUndo={studio.canUndo}
                  onUndo={studio.undo}
                />
              </div>
            )}
            {view === "summary" && (
              <div className="workspace-view workspace-scroll">
                <SummaryView
                  project={studio.project}
                  onEnterRoom={enterRoom}
                  onStartArranging={() => setView("arrange")}
                  onOpenStructure={() => setView("structure")}
                />
              </div>
            )}
          </>
        )}
      </main>
      <NoticeSnackbar
        notice={studio.notice}
        onShown={studio.dismissNotice}
        onRetrySave={studio.retryFailedSave}
        onRestoreSaved={studio.restoreSavedProject}
      />
      <input
        ref={uploadRef}
        className="sr-only"
        type="file"
        tabIndex={-1}
        accept="application/pdf,image/png,image/jpeg"
        onChange={(event) => {
          studio.uploadFloorPlan(event.target.files?.[0])
          event.target.value = ""
        }}
      />
      {manager && (
        <ProjectManagerDialog
          mode={manager}
          project={ready ? studio.project : null}
          conflict={Boolean(studio.conflict)}
          onClose={() => setManager(null)}
          onRename={studio.renameManagedProject}
          onCreate={
            isServerMode
              ? undefined
              : () => {
                  setManager(null)
                  setNewProjectOpen(true)
                }
          }
          onDelete={
            isServerMode
              ? undefined
              : async (id) => {
                  const result = await studio.removeManagedLocalProject(id)
                  if (result && result !== true)
                    resetNavigation(
                      result.room?.rooms?.length ? "arrange" : "structure"
                    )
                  return Boolean(result)
                }
          }
          onOpen={async (id) => {
            if (
              structureDirty &&
              !studio.dirty &&
              !window.confirm("저장하지 않은 구조가 있어요. 프로젝트를 열까요?")
            )
              return false
            const opened = await studio.openManagedProject(id)
            if (opened)
              resetNavigation(
                opened.room?.rooms?.length ? "arrange" : "structure"
              )
            return Boolean(opened)
          }}
          onCopy={async (name) => {
            if (structureDirty)
              throw new Error(
                "편집한 구조를 먼저 적용한 뒤 사본을 만들어 주세요."
              )
            const opened = await studio.copyManagedProject(name)
            if (opened)
              resetNavigation(
                opened.room?.rooms?.length ? "arrange" : "structure"
              )
            return Boolean(opened)
          }}
        />
      )}
      <NewProjectDialog
        open={newProjectOpen}
        onOpenChange={setNewProjectOpen}
        busy={studio.busy === "create"}
        onSubmit={async (name) => {
          const created = await studio.createProject(name)
          if (created) resetNavigation("structure")
          return created
        }}
      />
      <CommandReviewDialog
        review={ready ? studio.commandReview : null}
        project={studio.project}
        onCancel={studio.cancelCommandReview}
        onConfirm={studio.confirmCommandReview}
        onChoose={studio.chooseCommandCandidate}
        onRequestAgain={studio.requestCommandAgain}
      />
      <ProjectConflictDialog
        conflict={ready ? studio.conflict : null}
        onLoad={() => void studio.loadConflictLatest()}
        onDiscard={studio.discardConflictDraft}
        onReapply={() => void studio.reapplyConflictDraft()}
        onDismiss={studio.dismissConflict}
      />
      <ShortcutGuide open={guideOpen} view={view} onOpenChange={setGuideOpen} />
      <FloorPlanDialog
        open={floorPlanOpen && !studio.conflict?.open}
        project={studio.project}
        uploadAttempt={studio.uploadAttempt}
        uploadRef={uploadRef}
        busy={studio.busy !== null}
        onOpenChange={setFloorPlanOpen}
        onRetry={studio.retryUpload}
      />
    </div>
  )
}
