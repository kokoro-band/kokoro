import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { ActionButton } from "@seed-design/react"
import {
  Snackbar,
  SnackbarProvider,
  useSnackbarAdapter,
} from "seed-design/ui/snackbar"

import { AppBar, type StudioView } from "@/features/studio/components/AppBar"
import { ArrangeView } from "@/features/studio/components/ArrangeView"
import { CommandReviewDialog } from "@/features/studio/components/CommandReviewDialog"
import { FurnitureShop } from "@/features/studio/components/FurnitureShop"
import { FloorManager } from "@/features/studio/components/FloorManager"
import { FloorPlanDialog } from "@/features/studio/components/FloorPlanDialog"
import { ProjectStartup } from "@/features/studio/components/ProjectStartup"
import { ProjectConflictDialog } from "@/features/studio/components/ProjectConflictDialog"
import { ShortcutGuide } from "@/features/studio/components/ShortcutGuide"
import { StructureWorkspace } from "@/features/studio/components/StructureView"
import { structureDraftKey } from "@/features/studio/structure-draft-key"
import { SummaryTabs } from "@/features/studio/components/SummaryTabs"
import {
  useStudioController,
  type Notice,
} from "@/features/studio/hooks/useStudioController"
import { useShortcut } from "@/features/studio/hooks/useShortcut"
import {
  roomCenter,
  roomForFurniture,
} from "@/features/studio/house-navigation"
import { isServerMode } from "@/features/studio/project-api"
import {
  authRequired,
  currentSession,
  logout,
  subscribeSession,
} from "@/lib/auth"
import { useMediaQuery } from "@/lib/use-media-query"
import {
  canLeaveTo,
  guardLeaving,
  navigate,
  parseRoute,
  routeHref,
  useHashRoute,
} from "@/lib/hash-route"
import { HomeShell } from "@/features/home/components/HomeShell"
import { HomePage } from "@/features/home/components/HomePage"
import { ProjectsPage } from "@/features/home/components/ProjectsPage"
import { TemplatesPage } from "@/features/home/components/TemplatesPage"
import { useWorkspaceActions } from "@/features/home/workspace-queries"
import { markProjectOpened } from "@/features/home/workspace-store"
import { sampleProject } from "@/features/studio/data"
import { readLocalProject } from "@/features/studio/local-project-store"
import { FileInput } from "@/components/kokoro/FileInput"
import { Type } from "@/components/kokoro/Type"
import { GuidePage } from "@/features/help/components/GuidePage"
import { UpdatesPage } from "@/features/help/components/UpdatesPage"
import { SettingsPage } from "@/features/settings/components/SettingsPage"
import { readPreferences } from "@/features/settings/preferences"
import { GalleryPage } from "@/features/render/GalleryPage"
import { AssistantPage } from "@/features/assistant/components/AssistantPage"
import { EditorCameraContext } from "@/features/render/editor-camera"
import type { CameraPose } from "@/features/render/render-math"
import { isTyping } from "@/lib/is-typing"
import type { RoomModel } from "@/features/studio/types"

const RenderDialog = lazy(async () => {
  const module = await import("@/features/render/RenderDialog")
  return { default: module.RenderDialog }
})
const RenderGallery = lazy(async () => {
  const module = await import("@/features/render/RenderGallery")
  return { default: module.RenderGallery }
})

export default function App() {
  return (
    <SnackbarProvider>
      <Routes />
    </SnackbarProvider>
  )
}

function Routes() {
  const route = useHashRoute()
  if (route.name === "project")
    return <ProjectRoute key={route.projectId} projectId={route.projectId} />
  return (
    <HomeShell route={route}>
      {route.name === "projects" ? (
        <ProjectsPage route={route} />
      ) : route.name === "templates" ? (
        <TemplatesPage route={route} />
      ) : route.name === "guide" ? (
        <GuidePage sectionId={route.sectionId} />
      ) : route.name === "updates" ? (
        <UpdatesPage />
      ) : route.name === "settings" ? (
        <SettingsPage />
      ) : route.name === "gallery" ? (
        <GalleryPage />
      ) : route.name === "assistant" ? (
        <AssistantPage tab={route.tab} />
      ) : (
        <HomePage route={route} />
      )}
    </HomeShell>
  )
}

const unreadableText = {
  missing: {
    title: "프로젝트를 찾을 수 없어요",
    description:
      "지웠거나 다른 기기에서 만든 프로젝트일 수 있어요. 이 기기의 프로젝트 목록에서 다시 골라 주세요.",
  },
  corrupt: {
    title: "프로젝트를 읽지 못했어요",
    description:
      "저장된 내용의 형식이 맞지 않아요. 원본은 지우지 않고 그대로 두었어요.",
  },
  unavailable: {
    title: "기기 저장소를 열지 못했어요",
    description: "브라우저의 사이트 데이터 저장 권한을 확인해 주세요.",
  },
}

function ProjectRoute({ projectId }: { projectId: string }) {
  // The local demo checks the saved body first so a stale link never opens the example in its place.
  const [problem] = useState(() =>
    isServerMode ? null : readLocalProject(projectId).recovery
  )
  if (problem) {
    const text = unreadableText[problem]
    return (
      <main className="route-problem" role="alert">
        <Type variant="title" as="h1">
          {text.title}
        </Type>
        <Type variant="description" as="p">
          {text.description}
        </Type>
        <div className="route-problem-actions">
          <ActionButton asChild variant="brandSolid" size="medium">
            <a
              href={routeHref({
                name: "projects",
                scope: "all",
                folderId: null,
              })}
            >
              모든 프로젝트 보기
            </a>
          </ActionButton>
          <ActionButton asChild variant="neutralWeak" size="medium">
            <a href={routeHref({ name: "home" })}>홈으로</a>
          </ActionButton>
        </div>
      </main>
    )
  }
  return <Studio projectId={projectId} />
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
  useEffect(function disarmActionsAfterLeaving() {
    // Snackbars outlive the editor, so a stale action must not save the project that was closed.
    return () => {
      retryRef.current = () => {}
      restoreRef.current = () => {}
    }
  }, [])
  useEffect(
    function enqueueNoticeSnackbar() {
      if (!notice) return
      adapter.create({
        render: () => (
          <Snackbar
            variant={notice.tone}
            message={notice.text}
            {...(notice.action === "retrySave"
              ? {
                  actionLabel: "다시 저장",
                  onAction: () => retryRef.current(notice.id),
                }
              : notice.action === "restoreSaved"
                ? {
                    actionLabel: "되돌리기",
                    onAction: () => restoreRef.current(notice.id),
                  }
                : {})}
          />
        ),
      })
      onShown()
    },
    [adapter, notice, onShown]
  )
  return null
}

function Studio({ projectId }: { projectId: string }) {
  const studio = useStudioController(projectId)
  const workspace = useWorkspaceActions()
  const snackbar = useSnackbarAdapter()
  const signedIn = Boolean(
    useSyncExternalStore(subscribeSession, currentSession)
  )
  const uploadRef = useRef<HTMLInputElement>(null)
  const compactArrange = useMediaQuery("(max-width: 1023px)")
  const hasRooms = Boolean(studio.project.room?.rooms?.length)
  const startView = (): StudioView => {
    const preferred = readPreferences().startView
    if (preferred !== "auto") return preferred
    return hasRooms ? "arrange" : "structure"
  }
  const [view, setView] = useState<StudioView>(startView)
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
      const target = activeControl ?? workspace
      target.focus({ preventScroll: true })
    },
    []
  )
  const [roomIndex, setRoomIndex] = useState<number | null>(null)
  const [roomFloor, setRoomFloor] = useState(studio.activeFloorId)
  if (roomFloor !== studio.activeFloorId) {
    setRoomFloor(studio.activeFloorId)
    setRoomIndex(null)
  }
  const [structureDirty, setStructureDirty] = useState(false)
  const [floorPlanOpen, setFloorPlanOpen] = useState(false)
  const [applying, setApplying] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)
  const [renderPanel, setRenderPanel] = useState<"shot" | "gallery" | null>(
    null
  )
  const cameraReader = useRef<(() => CameraPose) | null>(null)
  const registerCameraReader = useCallback(
    (reader: (() => CameraPose) | null) => {
      cameraReader.current = reader
    },
    []
  )
  const [shotPose, setShotPose] = useState<CameraPose | null>(null)
  const ready = studio.projectLoad.status === "ready"
  // 서버에서 불러오는 프로젝트는 첫 화면을 그린 뒤에 도착하므로, 다 불러온
  const [viewProject, setViewProject] = useState(
    ready ? studio.project.id : null
  )
  if (ready && viewProject !== studio.project.id) {
    setViewProject(studio.project.id)
    setView(startView())
  }

  useShortcut("guide", () => setGuideOpen(true))
  useShortcut("viewStructure", () => setView("structure"), { enabled: ready })
  useShortcut("viewArrange", () => setView("arrange"), { enabled: ready })
  useShortcut("viewSummary", () => setView("summary"), { enabled: ready })
  // The structure editor owns saving because its unsaved draft is separate.
  useShortcut("save", studio.saveProject, {
    enabled: ready && view !== "structure",
  })

  const structureKey = useMemo(
    () => structureDraftKey(studio.project, studio.editorEpoch),
    [studio.project, studio.editorEpoch]
  )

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

  const confirmLeaveRef = useRef(studio.confirmLeave)
  // Counts edits so an approval to leave expires once the user edits again.
  const editsRef = useRef({ project: studio.project, drafts: 0 })
  useEffect(function synchronizeLeaveCheck() {
    confirmLeaveRef.current = studio.confirmLeave
    editsRef.current.project = studio.project
  })
  const lastDraftRef = useRef<RoomModel | null>(null)
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])
  const unchangedSince = () => {
    const { project, drafts } = editsRef.current
    return () =>
      editsRef.current.project === project && editsRef.current.drafts === drafts
  }

  useEffect(
    function recordOpened() {
      markProjectOpened(projectId).catch(() => {})
    },
    [projectId]
  )

  useEffect(
    function askBeforeLeavingByHistory() {
      return guardLeaving((nextHash) => {
        const next = parseRoute(nextHash)
        return (
          (next.name === "project" && next.projectId === projectId) ||
          confirmLeaveRef.current()
        )
      })
    },
    [projectId]
  )

  const leave = () => confirmLeaveRef.current()

  const keepStructureDraft = () =>
    structureDirty &&
    !window.confirm(
      "저장하지 않은 구조 변경이 있어요. 층을 바꾸면 이 변경은 사라져요. 계속할까요?"
    )
  const floorAction =
    <T extends unknown[]>(action: (...args: T) => Promise<boolean>) =>
    (...args: T) => {
      if (keepStructureDraft()) return
      void action(...args)
    }

  const openExample = () => {
    if (!leave()) return
    const approved = unchangedSince()
    const example = structuredClone(sampleProject)
    workspace
      .createAndOpen(
        {
          name: example.name,
          room: example.room,
          furniture: example.furniture,
          origin: { kind: "sample" },
        },
        // Opens only from the editor that asked; otherwise it stays listed.
        (createdId) => {
          if (!mountedRef.current) return
          const route = { name: "project", projectId: createdId } as const
          // A field still being typed in, or any edit since the approval,
          // keeps this editor open; the example waits in the list.
          if (approved() && !isTyping(document.activeElement)) {
            navigate(route, { approved: true })
            return
          }
          snackbar.create({
            render: () => (
              <Snackbar
                message="예제 집을 만들었어요."
                actionLabel="열기"
                onAction={() => {
                  if (canLeaveTo(route)) navigate(route, { approved: true })
                }}
              />
            ),
          })
        }
      )
      .catch((error: unknown) =>
        snackbar.create({
          render: () => (
            <Snackbar
              variant="critical"
              message={
                error instanceof Error
                  ? error.message
                  : "예제 집을 열지 못했어요."
              }
            />
          ),
        })
      )
  }

  const startNewProject = () => {
    if (!leave()) return
    navigate({ name: "home", create: "chooser" }, { approved: true })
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
        view={view}
        structureDirty={structureDirty && view !== "structure"}
        structurePending={structureDirty}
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
        onCreateProject={startNewProject}
        onOpenSample={openExample}
        onOpenFloorPlan={() => setFloorPlanOpen(true)}
        onExport={studio.exportProject}
        onOpenShortcuts={() => setGuideOpen(true)}
        onLogout={authRequired && signedIn ? signOut : undefined}
        onOpenRender={() => {
          setShotPose(cameraReader.current?.() ?? null)
          setRenderPanel("shot")
        }}
        onOpenGallery={() => setRenderPanel("gallery")}
        floorControl={
          ready && view !== "summary" ? (
            <FloorManager
              floors={studio.floors}
              activeFloorId={studio.activeFloorId}
              ghostFloors={studio.ghostFloors}
              disabled={
                applying ||
                studio.editingLocked ||
                studio.busy !== null ||
                Boolean(studio.conflict)
              }
              onSelect={floorAction(studio.selectFloor)}
              onAdd={floorAction(studio.addFloor)}
              onRename={floorAction(studio.renameFloor)}
              onMove={floorAction(studio.moveFloor)}
              onHeightChange={floorAction(studio.setFloorHeight)}
              onDelete={floorAction(studio.deleteFloor)}
              onGhostChange={studio.setGhostFloors}
            />
          ) : undefined
        }
      />
      <main id="workspace" className="workspace" tabIndex={-1}>
        {ready && view !== "summary" && (
          <h1 className="sr-only">
            {studio.project.name} {view === "structure" ? "구조" : "배치"}
          </h1>
        )}
        {!ready ? (
          <ProjectStartup
            state={studio.projectLoad}
            onRetry={studio.retryProjectLoad}
            onCreate={startNewProject}
            onLogout={authRequired && signedIn ? signOut : undefined}
          />
        ) : (
          <>
            <div className="workspace-view" hidden={view !== "structure"}>
              <StructureWorkspace
                key={`${studio.project.id}:${studio.activeFloorId}:${studio.editorEpoch}`}
                draftKey={structureKey}
                room={studio.project.room}
                wallHeight={
                  studio.floors.find(
                    (floor) => floor.id === studio.activeFloorId
                  )?.height
                }
                active={view === "structure"}
                saving={
                  applying ||
                  studio.editingLocked ||
                  studio.conflict?.status === "applying"
                }
                onDirtyChange={setStructureDirty}
                onDraftChange={(room, poses) => {
                  if (room !== lastDraftRef.current)
                    editsRef.current.drafts += 1
                  lastDraftRef.current = room
                  studio.rememberRoomDraft(room, poses)
                }}
                onApply={(nextRoom, poses) => {
                  setApplying(true)
                  void studio
                    .applyRoom(nextRoom, "structure", poses)
                    .then((saved) => {
                      setApplying(false)
                      if (saved) resetNavigation("arrange")
                    })
                }}
              />
            </div>
            {view === "arrange" && (
              <div
                className="workspace-view"
                ref={focusArrangeAfterShop}
                tabIndex={-1}
              >
                <EditorCameraContext value={registerCameraReader}>
                  <ArrangeView
                    studio={studio}
                    roomIndex={roomIndex}
                    isMobile={compactArrange}
                    onRoomChange={setRoomIndex}
                    onOpenStructure={() => setView("structure")}
                  />
                </EditorCameraContext>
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
                  onAdd={(id, room) =>
                    studio.addFurniture(id, roomCenter(room), room)
                  }
                  onOpenStructure={() => setView("structure")}
                  onArrange={() => {
                    returningFromShop.current = true
                    setView("arrange")
                  }}
                  editingLocked={
                    studio.editingLocked ||
                    studio.conflict?.status === "applying"
                  }
                  canUndo={studio.canUndo}
                  onUndo={studio.undo}
                />
              </div>
            )}
            {view === "summary" && (
              <div className="workspace-view workspace-scroll">
                <SummaryTabs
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
      <FileInput
        inputRef={uploadRef}
        accept="application/pdf,image/png,image/jpeg"
        label="도면 파일"
        onFile={studio.uploadFloorPlan}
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
      <Suspense fallback={null}>
        {ready && renderPanel === "shot" && (
          <RenderDialog
            project={studio.visibleProject}
            currentPose={shotPose}
            onClose={() => setRenderPanel(null)}
            onOpenGallery={() => setRenderPanel("gallery")}
          />
        )}
        {ready && renderPanel === "gallery" && (
          <RenderGallery
            projectId={studio.project.id}
            onClose={() => setRenderPanel(null)}
          />
        )}
      </Suspense>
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
