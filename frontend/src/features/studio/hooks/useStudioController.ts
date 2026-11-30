import {
  applyFloorFinishes,
  restoreFloorFinishes,
  type FloorFinishEdit,
  type FinishScope,
} from "../floor-finishes"
import {
  furnitureViewScope,
  storeFurnitureVisibility,
  useFurnitureVisibility,
} from "../furniture-visibility"
import { transferFurniture, type FloorFurnitureMove } from "../floor-furniture"
import {
  activeFloorId,
  canonicalProject,
  floorList,
  addFloor,
  switchFloor,
  renameFloor,
  moveFloor,
  setFloorHeight,
  deleteFloor,
  projectOnFloor,
  isUpperFloorActive,
} from "../floors"
import { saveFloors } from "../project-api"
import { kallaxColorOptions } from "../kallax-color-options"
import { importRecentFinishes } from "../local-finish-import"
import { finishSelection, type Surface } from "../room-finishes"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useRef, useState } from "react"
import {
  authRequired,
  currentSession,
  subscribeSession,
} from "@/lib/auth-session"
import { ApiError } from "@/lib/http-client"
import { commandLayoutKey, CommandReviewExpiredError } from "../command-review"
import {
  activateLocalProject,
  deleteLocalProject,
  getLocalProject,
  saveLocalProject,
} from "../local-project-store"
import { proposeBrowserIntent } from "../browser-ai-command"
import { requestLocalLayoutIntent, type LocalLayoutIntent } from "../local-ai"
import type { BrowserIntent } from "../browser-ai-intent"

import { initialMessages, sampleProject } from "@/features/studio/data"
import { rankPhotoFurnitureModels } from "../photo-furniture-model"
import {
  isServerMode,
  fetchFurnitureCatalog,
  sendLayoutIntent,
  forgetActiveProject,
  getProject,
  listProjects,
  renameServerProject,
  copyServerProject,
  makeFurniture,
  readActiveProjectId,
  readSavedProjectWithRecovery,
  rememberActiveProject,
} from "@/features/studio/project-api"
import {
  confirmCommandMutationOptions,
  createProjectMutationOptions,
  executeProjectMutation,
  projectQueryOptions,
  projectKeys,
  saveProjectMutationOptions,
  saveRoomMutationOptions,
  sendCommandMutationOptions,
  uploadPlanMutationOptions,
} from "@/features/studio/project-queries"
import {
  ClosingWrites,
  mergeFurniture,
  ProjectWriteQueue,
  sameFurniture,
  saveFailureKind,
  WriteCancelledError,
  WriteSkippedError,
} from "@/features/studio/project-write-queue"
import {
  withDirectionParticle,
  withObjectParticle,
} from "@/features/studio/format"
import {
  roomCenter,
  roomForFurniture,
} from "@/features/studio/house-navigation"
import {
  arrayFurniture,
  type FurnitureArray,
  constrainFurniturePose,
  canDropFurniture,
  findFreePlacement,
  findFurniturePlacement,
  turnBlocker,
} from "@/features/studio/furniture-motion"
import { minSideCm, maxSideCm } from "../photo-measure"
import { customFurnitureId } from "../types"
import type {
  FurnitureSize,
  RoomModel,
  RoomLabel,
  Category,
  ChatMessage,
  CommandReview,
  Furniture,
  Point2,
  Project,
  ProjectLoadState,
  UploadAttempt,
  ViewMode,
} from "@/features/studio/types"

import {
  chatInputError,
  maxFurnitureCount,
  projectNameError,
} from "../input-limits"

export type Notice = {
  id: number
  text: string
  tone: "default" | "positive" | "critical"
  action?: "retrySave" | "restoreSaved" | { retry: () => void }
}

type SaveError = "network" | "rejected" | "conflict"

export type ProjectConflict = {
  base: Project
  latest?: Project
  floorMissing?: boolean
  status: "idle" | "loading" | "applying"
  error: string
  open: boolean
}

/** Wait this long without another notice before announcing an autosave. */
const autosaveNoticeQuietMs = 45_000

const maxFloorPlanBytes = 15 * 1024 * 1024
const supportedFloorPlanTypes = ["application/pdf", "image/png", "image/jpeg"]

function validateFloorPlan(file: File) {
  if (!supportedFloorPlanTypes.includes(file.type))
    return "PDF, PNG, JPG 파일만 올릴 수 있어요."
  if (file.size > maxFloorPlanBytes) return "15MB 이하의 파일만 올릴 수 있어요."
  if (file.size === 0) return "비어 있는 파일이에요. 다른 파일을 골라 주세요."
  return null
}

function round(value: number) {
  return Math.round(value * 10) / 10
}

// The current intent API identifies an ambiguous intent in its numbered reply.
// Never guess an index for a multi-intent request if that format is absent.
function localCandidateIndex(
  intent: LocalLayoutIntent,
  reply: string,
  candidates: number
) {
  if (!candidates) return undefined
  const count = intent.intents?.length ?? 0
  const match = /^(\d+)번째 명령/.exec(reply)
  const index = match ? Number(match[1]) - 1 : count === 1 ? 0 : -1
  if (index < 0 || index >= count)
    throw new Error("대상 명령을 확인할 수 없어요. 한 가구씩 요청해 주세요.")
  return index
}

function isConfirmationPending(review: CommandReview | null) {
  return Boolean(
    review?.response.requiresConfirmation &&
    (review.status === "applying" || review.status === "retry")
  )
}

export function useStudioController() {
  const [initial] = useState(() =>
    isServerMode
      ? { project: structuredClone(sampleProject), recovery: null }
      : readSavedProjectWithRecovery()
  )
  const [project, setProject] = useState<Project>(initial.project)
  const [projectLoad, setProjectLoad] = useState<ProjectLoadState>(
    isServerMode
      ? { status: "loading", message: "" }
      : { status: "ready", message: "" }
  )
  const visibilityScope = furnitureViewScope(
    project,
    isServerMode,
    isServerMode ? currentSession()?.username : undefined
  )
  const hiddenFurniture = useFurnitureVisibility(project, visibilityScope)
  const [selectionId, setSelectedId] = useState<string | null>(null)
  const selectedId =
    selectionId && hiddenFurniture.has(selectionId) ? null : selectionId
  const [mode, setMode] = useState<ViewMode>("3d")
  const [category, setCategory] = useState<Category>("전체")
  const [leftTab, setLeftTab] = useState<"furniture" | "placed">("furniture")
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages)
  const [assistantEngine, setAssistantEngine] = useState<
    "rules" | "webgpu" | "ollama"
  >("rules")
  const [browserAiStatus, setBrowserAiStatus] = useState("")
  const [input, setInput] = useState("")
  const [commandReview, setCommandReviewState] = useState<CommandReview | null>(
    null
  )
  const commandReviewRef = useRef<CommandReview | null>(null)
  const localAiAbortRef = useRef<AbortController | null>(null)
  const commandOperationRef = useRef<symbol | null>(null)
  const setCommandReview = useCallback(function setCommandReview(
    next: CommandReview | null
  ) {
    commandReviewRef.current = next
    setCommandReviewState(next)
  }, [])
  const floorLock = useRef(false)
  const [floorChanging, setFloorChanging] = useState(false)
  const editingLocked = floorChanging || isConfirmationPending(commandReview)
  useEffect(() => () => localAiAbortRef.current?.abort(), [])

  const [notice, setNoticeState] = useState<Notice | null>(() =>
    initial.recovery
      ? {
          id: 1,
          tone: "critical",
          text:
            initial.recovery === "corrupt"
              ? "저장된 프로젝트를 읽지 못해 예제를 열었어요. 원본은 기기에 남아 있어요. 편집을 저장하면 예제로 대체됩니다."
              : "기기 저장소에 접근할 수 없어 예제를 열었어요. 브라우저 저장 권한을 확인해 주세요.",
        }
      : null
  )
  const noticeIdRef = useRef(initial.recovery ? 1 : 0)
  const lastNoticeAtRef = useRef(initial.recovery ? Date.now() : 0)
  const setNotice = useCallback(function setNotice(
    text: string,
    tone: Notice["tone"] = "default",
    action?: Notice["action"]
  ) {
    if (text) lastNoticeAtRef.current = Date.now()
    setNoticeState(
      text ? { id: (noticeIdRef.current += 1), text, tone, action } : null
    )
  }, [])
  const [busy, setBusy] = useState<
    "chat" | "save" | "upload" | "create" | null
  >(null)
  const [uploadAttempt, setUploadAttempt] = useState<UploadAttempt | null>(null)
  type VisibilityEdit = {
    visibility: { scope: string; id: string; hidden: boolean }
  }
  type LocalEdit = Furniture[] | { room: RoomModel } | VisibilityEdit
  type Edit = LocalEdit | FloorFurnitureMove | FloorFinishEdit
  const [past, setPast] = useState<Edit[]>([])
  const [future, setFuture] = useState<Edit[]>([])
  const [dirty, setDirty] = useState(false)
  const [editorEpoch, setEditorEpoch] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<SaveError | null>(null)
  const [conflict, setConflictState] = useState<ProjectConflict | null>(null)
  const conflictRef = useRef<ProjectConflict | null>(null)
  const recoveryOperationRef = useRef<symbol | null>(null)
  const pendingRoomRef = useRef<RoomModel | null>(null)
  const setConflict = useCallback(function setConflict(
    next: ProjectConflict | null
  ) {
    conflictRef.current = next
    setConflictState(next)
  }, [])

  const queryClient = useQueryClient()
  const createProjectMutation = useMutation(
    createProjectMutationOptions(queryClient)
  )

  // A signed-in account never falls back to the shared sample, which another owner holds.
  const activeProjectIdRef = useRef(
    readActiveProjectId() ?? (authRequired ? null : sampleProject.id)
  )
  const startedInitialLoadRef = useRef(false)
  /** The queue holds the server-confirmed snapshot; this ref holds the visible draft. */
  const projectRef = useRef(project)
  const transientBaseRef = useRef<Furniture[] | null>(null)
  const queueRef = useRef<ProjectWriteQueue | null>(null)
  const closingWritesRef = useRef(new ClosingWrites())
  /** Increases on every project switch so a slower load or create cannot replace a newer project. */
  const navigationRef = useRef(0)
  const layoutPromiseRef = useRef<Promise<Project> | null>(null)
  // Recovery actions belong to a specific failure, not the most recent informational notice.
  const saveFailureRef = useRef<{
    noticeId: number
    queue: ProjectWriteQueue
    kind: SaveError
  } | null>(null)

  const selected = project.furniture.find((item) => item.id === selectedId)
  const roomBounds = project.room?.bounds ?? {
    width: project.dimensions.width,
    depth: project.dimensions.depth,
  }

  const dismissNotice = useCallback(() => setNotice(""), [setNotice])

  const setDraft = useCallback(function setDraft(next: Project) {
    projectRef.current = next
    setProject(next)
  }, [])

  const isCurrent = useCallback(function isCurrent(queue: ProjectWriteQueue) {
    return queueRef.current === queue && !queue.closed
  }, [])

  const syncSaveState = useCallback(function syncSaveState() {
    const queue = queueRef.current
    if (!queue) return
    setSaving(queue.busy)
    // Carry confirmed metadata forward without replacing edits made while a request was pending.
    if (queue.saved.revision !== projectRef.current.revision) {
      const next = { ...projectRef.current, revision: queue.saved.revision }
      projectRef.current = next
      setProject(next)
    }
    setDirty(
      queue.busy ||
        conflictRef.current !== null ||
        pendingRoomRef.current !== null ||
        transientBaseRef.current !== null ||
        !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
    )
  }, [])

  const makeQueue = useCallback(
    function makeQueue(saved: Project, after?: Promise<unknown>) {
      const queue: ProjectWriteQueue = new ProjectWriteQueue(saved, {
        after,
        saveLayout: async (base, furniture) => {
          const saved = await executeProjectMutation(
            queryClient,
            saveProjectMutationOptions(queryClient, base.id),
            { ...base, furniture }
          )
          return saved
        },
        onChange: () => {
          if (queueRef.current === queue) syncSaveState()
        },
      })
      return queue
    },
    [queryClient, syncSaveState]
  )

  const currentQueue = useCallback(
    function currentQueue() {
      // The first local edit can update the draft before creating the queue.
      // Seed it from the loaded snapshot so that edit is not mistaken for a save.
      queueRef.current ??= makeQueue(initial.project)
      return queueRef.current
    },
    [initial.project, makeQueue]
  )

  const hasUnsavedChanges = useCallback(
    function hasUnsavedChanges() {
      const queue = currentQueue()
      return (
        queue.busy ||
        conflictRef.current !== null ||
        pendingRoomRef.current !== null ||
        transientBaseRef.current !== null ||
        !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
      )
    },
    [currentQueue]
  )

  function confirmLeave() {
    return (
      !hasUnsavedChanges() ||
      window.confirm(
        "아직 저장하지 않은 변경이 있어요. 다른 프로젝트로 가면 이 변경은 사라져요. 이동할까요?"
      )
    )
  }

  /** Cancel queued writes and remember when the in-flight request finishes. */
  const closeQueue = useCallback(
    function closeQueue() {
      localAiAbortRef.current?.abort()
      localAiAbortRef.current = null
      return closingWritesRef.current.add(currentQueue())
    },
    [currentQueue]
  )

  useEffect(
    function stopPreviousAccountWork() {
      if (!authRequired) return
      const owner = currentSession()?.username
      let closed = false
      const closeOnSwitch = () => {
        if (closed || currentSession()?.username === owner) return
        closed = true
        navigationRef.current += 1
        void closeQueue()
        queryClient.clear()
      }
      const unsubscribe = subscribeSession(closeOnSwitch)
      return () => {
        unsubscribe()
        closeOnSwitch()
      }
    },
    [closeQueue, queryClient]
  )

  /**
   * Wait for outstanding writes before reopening. Guest tabs share the legacy slot that identifies the last opened house.
   */
  const closingFor = useCallback(function closingFor(projectId: string) {
    return isServerMode
      ? closingWritesRef.current.for(projectId)
      : closingWritesRef.current.all()
  }, [])

  const openProject = useCallback(
    function openProject(saved: Project) {
      noticeIdRef.current += 1
      queueRef.current = makeQueue(saved, closingFor(saved.id))
      layoutPromiseRef.current = null
      transientBaseRef.current = null
      setDraft(saved)
      setEditorEpoch((epoch) => epoch + 1)
      setSelectedId(null)
      setPast([])
      setFuture([])
      setUploadAttempt(null)
      commandOperationRef.current = null
      setCommandReview(null)
      setBusy(null)
      setBrowserAiStatus("")
      setSaveError(null)
      setConflict(null)
      recoveryOperationRef.current = null
      pendingRoomRef.current = null
      saveFailureRef.current = null
      syncSaveState()
    },
    [
      closingFor,
      makeQueue,
      setDraft,
      syncSaveState,
      setCommandReview,
      setConflict,
    ]
  )

  const reportConflict = useCallback(
    function reportConflict(error: unknown, open = true) {
      const queue = queueRef.current
      if (!queue || queue.closed) return
      queue.suspend(error)
      setSaveError("conflict")
      saveFailureRef.current = null
      setCommandReview(null)
      setConflict({ base: queue.saved, status: "idle", error: "", open })
      setDirty(true)
      setNotice(
        "서버 내용이 바뀌어 저장을 멈췄어요. 편집한 내용은 화면에 남아 있어요.",
        "critical"
      )
    },
    [setConflict, setCommandReview, setNotice]
  )

  const reportSaveFailure = useCallback(
    function reportSaveFailure(error: unknown) {
      if (error instanceof WriteSkippedError) {
        // The earlier failure already reported the cause; keep only the unsaved state.
        setSaveError((current) => current ?? "network")
        return
      }
      const kind = saveFailureKind(error)
      if (kind === "conflict") {
        reportConflict(error)
        return
      }
      const queue = queueRef.current
      if (queue) {
        saveFailureRef.current = {
          noticeId: noticeIdRef.current + 1,
          queue,
          kind,
        }
      }
      setSaveError(kind)
      const message =
        error instanceof Error ? error.message : "자동으로 저장하지 못했어요."
      setNotice(
        kind === "rejected"
          ? `${message} 이 배치는 저장되지 않았어요.`
          : message,
        "critical",
        kind === "rejected" ? "restoreSaved" : "retrySave"
      )
    },
    [setNotice, reportConflict]
  )

  // Server mode autosaves to the server; the local demo autosaves in this browser.
  const persistLayout = useCallback(
    function persistLayout(furniture: Furniture[]) {
      const queue = currentQueue()
      if (conflictRef.current || recoveryOperationRef.current) {
        setDirty(true)
        return Promise.resolve(queue.saved)
      }
      const promise = queue.saveLayout(furniture)
      if (promise === layoutPromiseRef.current) return promise
      layoutPromiseRef.current = promise
      promise.then(
        () => {
          if (!isCurrent(queue)) return
          setSaveError(null)
          saveFailureRef.current = null
          if (
            !queue.busy &&
            Date.now() - lastNoticeAtRef.current > autosaveNoticeQuietMs
          ) {
            setNotice("자동으로 저장했어요.", "positive")
          }
        },
        (error: unknown) => {
          if (!isCurrent(queue)) return
          if (error instanceof WriteCancelledError) return
          reportSaveFailure(error)
        }
      )
      return promise
    },
    [currentQueue, isCurrent, reportSaveFailure, setNotice]
  )

  const loadServerProject = useCallback(
    async function loadServerProject(
      projectId: string,
      onMissing?: () => Promise<void>,
      onOpened?: () => void
    ) {
      const navigation = (navigationRef.current += 1)
      activeProjectIdRef.current = projectId
      setProjectLoad({ status: "loading", message: "" })
      void closeQueue()
      // Reopen the same project only after its outgoing request finishes, so the load includes that change.
      await closingFor(projectId)
      if (navigationRef.current !== navigation) return
      try {
        const loaded = await queryClient.fetchQuery(
          projectQueryOptions(projectId)
        )
        if (navigationRef.current !== navigation) return
        rememberActiveProject(loaded.id)
        openProject(loaded)
        setProjectLoad({ status: "ready", message: "" })
        onOpened?.()
      } catch (error) {
        if (navigationRef.current !== navigation) return
        if (onMissing && error instanceof ApiError && error.status === 404)
          return onMissing()
        setProjectLoad({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "프로젝트를 불러오지 못했어요.",
        })
      }
    },
    [closeQueue, closingFor, openProject, queryClient]
  )

  /** Opens the account's most recent project, or the first-project screen when it has none. */
  const loadLatestProject = useCallback(
    async function loadLatestProject() {
      const navigation = (navigationRef.current += 1)
      setProjectLoad({ status: "loading", message: "" })
      try {
        const [latest] = await listProjects()
        if (navigationRef.current !== navigation) return
        if (latest) return loadServerProject(latest.id)
        setProjectLoad({ status: "empty", message: "" })
      } catch (error) {
        if (navigationRef.current !== navigation) return
        setProjectLoad({
          status: "error",
          message:
            error instanceof Error
              ? error.message
              : "프로젝트 목록을 불러오지 못했어요.",
        })
      }
    },
    [loadServerProject]
  )

  /** Opens the remembered project, or else the account's most recent one. */
  const loadStartupProject = useCallback(
    async function loadStartupProject() {
      const remembered = activeProjectIdRef.current
      if (!remembered) return loadLatestProject()
      // A remembered project can vanish when the demo database is reset.
      return loadServerProject(remembered, async () => {
        forgetActiveProject()
        activeProjectIdRef.current = null
        await loadLatestProject()
      })
    },
    [loadLatestProject, loadServerProject]
  )

  useEffect(
    function loadInitialServerProject() {
      if (!isServerMode || startedInitialLoadRef.current) return
      startedInitialLoadRef.current = true
      void loadStartupProject()
    },
    [loadStartupProject]
  )

  useEffect(
    function warnBeforeLeavingUnsavedProject() {
      if (!dirty && !saving) return
      const warn = (event: BeforeUnloadEvent) => event.preventDefault()
      window.addEventListener("beforeunload", warn)
      return () => window.removeEventListener("beforeunload", warn)
    },
    [dirty, saving]
  )

  function commitFurniture(next: Furniture[]) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return
    if (
      recoveryOperationRef.current &&
      conflictRef.current?.status === "applying"
    )
      return
    const updated = { ...projectRef.current, furniture: next }
    setPast((history) => [...history.slice(-29), project.furniture])
    setFuture([])
    setDraft(updated)
    void persistLayout(next)
  }

  const selectFurniture = useCallback(function selectFurniture(
    id: string | null
  ) {
    setSelectedId(id)
  }, [])

  /** Shows a pose as an unsaved preview. `commitPreview` saves it as one edit. */
  const showFurniturePose = useCallback(function showFurniturePose(
    id: string,
    pose: (current: Furniture) => Furniture
  ) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return false
    if (
      recoveryOperationRef.current &&
      conflictRef.current?.status === "applying"
    )
      return false
    const current = projectRef.current.furniture.find((item) => item.id === id)
    if (!current || current.locked) return false
    const next = pose(current)
    if (
      next.x === current.x &&
      next.z === current.z &&
      next.rotation === current.rotation
    )
      return false
    transientBaseRef.current ??= projectRef.current.furniture
    const updated = {
      ...projectRef.current,
      furniture: projectRef.current.furniture.map((item) =>
        item.id === id ? next : item
      ),
    }
    projectRef.current = updated
    setProject(updated)
    setDirty(true)
    return true
  }, [])

  const previewFurniture = useCallback(
    function previewFurniture(
      id: string,
      update: Partial<Furniture>,
      magnetic = false
    ) {
      return showFurniturePose(id, (current) =>
        constrainFurniturePose(
          projectRef.current,
          current,
          update,
          undefined,
          magnetic
        )
      )
    },
    [showFurniturePose]
  )

  const moveFurniture = useCallback(
    function moveFurniture(id: string, x: number, z: number) {
      return previewFurniture(id, { x, z }, true)
    },
    [previewFurniture]
  )

  /**
   * Wall-limits a pose without changing the project. A VR grab calls this
   * every frame and moves only the 3D model, so React does not re-render.
   */
  const constrainPose = useCallback(function constrainPose(
    item: Furniture,
    update: Partial<Pick<Furniture, "x" | "z" | "rotation">>
  ) {
    return constrainFurniturePose(projectRef.current, item, update)
  }, [])

  /** Applies a released VR pose. It was wall-limited along the hand path, so
   * a valid pose is kept exactly; an invalid one is swept like a drag. */
  const placeFurniture = useCallback(
    function placeFurniture(
      id: string,
      pose: Pick<Furniture, "x" | "z" | "rotation">
    ) {
      return showFurniturePose(id, (current) => {
        const target = { ...current, ...pose }
        return findFurniturePlacement(projectRef.current, target) === target
          ? target
          : constrainFurniturePose(projectRef.current, current, pose)
      })
    },
    [showFurniturePose]
  )

  const commitPreview = useCallback(
    function commitPreview() {
      if (floorLock.current || isConfirmationPending(commandReviewRef.current))
        return
      const base = transientBaseRef.current
      transientBaseRef.current = null
      if (!base || base === projectRef.current.furniture) {
        syncSaveState()
        return
      }
      setPast((history) => [...history.slice(-29), base])
      setFuture([])
      void persistLayout(projectRef.current.furniture)
    },
    [persistLayout, syncSaveState]
  )

  function editSelectedPhotoFurniture(
    size: FurnitureSize,
    modelCatalogId?: string
  ): string | null {
    const current = projectRef.current.furniture.find(
      (item) => item.id === selectedId
    )
    if (
      floorLock.current ||
      isConfirmationPending(commandReviewRef.current) ||
      conflictRef.current?.status === "applying"
    )
      return "진행 중인 작업이 끝난 뒤 다시 시도해 주세요."
    if (
      current?.catalogId !== customFurnitureId ||
      !current.size ||
      current.locked
    )
      return "잠금이 풀린 사진 가구의 치수와 외형을 수정할 수 있어요."
    if (
      [size.width, size.depth, size.height].some(
        (side) =>
          !Number.isFinite(side) ||
          side < minSideCm / 100 ||
          side > maxSideCm / 100
      )
    )
      return `각 치수는 ${minSideCm}~${maxSideCm}cm로 입력해 주세요.`
    const resized =
      current.size.width !== size.width ||
      current.size.depth !== size.depth ||
      current.size.height !== size.height
    if (!resized && current.modelCatalogId === modelCatalogId) return null
    if (
      modelCatalogId &&
      !rankPhotoFurnitureModels(current.category, size).some(
        (candidate) => candidate.id === modelCatalogId
      )
    )
      return "같은 종류의 가구 외형을 골라 주세요."
    const project = projectRef.current
    const edited = { ...current, size, modelCatalogId }
    if (resized) {
      if (size.height > (project.room?.wallHeight ?? project.dimensions.height))
        return "천장보다 높아요. 가구 높이를 다시 확인해 주세요."
      if (!canDropFurniture(project, edited))
        return "이 크기는 벽이나 다른 가구에 닿거나 방을 벗어나요. 치수나 위치를 확인해 주세요."
    }
    commitFurniture(
      project.furniture.map((item) => (item.id === current.id ? edited : item))
    )
    return null
  }

  function updateSelected(update: Partial<Furniture>) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return null
    if (conflictRef.current?.status === "applying") return null
    const current = projectRef.current.furniture.find(
      (item) => item.id === selectedId
    )
    if (!current || current.locked) return null
    // A turn with no room is refused whole. Turning part-way or shifting the
    // item to make room would both move it somewhere the user did not ask for.
    const blocker =
      update.rotation !== undefined && Number.isFinite(update.rotation)
        ? turnBlocker(projectRef.current, current, update.rotation)
        : null
    if (blocker) {
      setNotice(
        blocker === "wall"
          ? "벽에 닿아서 돌릴 수 없어요. 벽에서 조금 떼어 놓고 다시 돌려 주세요."
          : `${blocker.name}에 닿아서 돌릴 수 없어요. 자리를 넓힌 뒤 다시 돌려 주세요.`,
        "critical"
      )
      return current
    }
    const next = constrainFurniturePose(
      projectRef.current,
      current,
      update,
      undefined,
      false
    )
    if (
      next.x === current.x &&
      next.z === current.z &&
      next.rotation === current.rotation
    )
      return current
    commitFurniture(
      projectRef.current.furniture.map((item) =>
        item.id === selectedId ? next : item
      )
    )
    return next
  }

  /** Keeps the item's identity and rotation and finds free floor in `room`. */
  function moveSelectedToRoom(room: RoomLabel) {
    if (conflictRef.current?.status === "applying") return null
    const current = projectRef.current.furniture.find(
      (item) => item.id === selectedId
    )
    if (!current || current.locked) return null
    const [x, z] = roomCenter(room)
    const placed = findFreePlacement(
      projectRef.current,
      { ...current, x: round(x), z: round(z) },
      room
    )
    if (!placed) {
      setNotice(`${room.name}에는 이 가구를 놓을 자리가 없어요.`, "critical")
      return null
    }
    commitFurniture(
      projectRef.current.furniture.map((item) =>
        item.id === current.id ? placed : item
      )
    )
    setNotice(
      `${withObjectParticle(current.name)} ${withDirectionParticle(room.name)} 옮겼어요.`
    )
    return placed
  }

  function recordFloorEdit(inverse: Edit, history: "record" | "undo" | "redo") {
    if (history === "undo") {
      setPast((entries) => entries.slice(0, -1))
      setFuture((entries) => [inverse, ...entries])
    } else {
      setPast((entries) => [...entries.slice(-29), inverse])
      setFuture((entries) => (history === "redo" ? entries.slice(1) : []))
    }
  }

  async function moveAcrossFloors(
    id: string,
    target: Parameters<typeof transferFurniture>[2],
    history: "record" | "undo" | "redo"
  ) {
    let inverse: FloorFurnitureMove
    return changeFloor(
      (current) => {
        const move = transferFurniture(current, id, target)
        inverse = move.inverse
        return move.project
      },
      true,
      () => {
        setSelectedId(id)
        recordFloorEdit(inverse, history)
      }
    )
  }

  async function moveSelectedToFloor(floorId: string, roomIndex: number) {
    if (!selectedId) return false
    const moved = await moveAcrossFloors(
      selectedId,
      { floorId, roomIndex },
      "record"
    )
    if (moved) {
      const current = projectRef.current
      const room = current.room?.rooms[roomIndex]
      const floor = floorList(current).find((entry) => entry.id === floorId)
      if (floor && room)
        setNotice(`${floor.name} ${room.name}에 가구를 옮겼어요.`)
    }
    return moved
  }

  function arraySelected(options: FurnitureArray): string | null {
    if (
      isConfirmationPending(commandReviewRef.current) ||
      conflictRef.current?.status === "applying"
    )
      return "진행 중인 변경을 마친 뒤 다시 시도해 주세요."
    const current = projectRef.current
    const source = current.furniture.find((item) => item.id === selectedId)
    if (!source) return "배치할 가구를 먼저 선택해 주세요."
    const copies = arrayFurniture(current, source, options)
    if (typeof copies === "string") return copies
    commitFurniture([...current.furniture, ...copies])
    setNotice(`${source.name} ${copies.length}개를 추가했어요.`)
    return null
  }

  function copySelectedToRoom(destinationIndex?: number) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return
    if (conflictRef.current?.status === "applying") return
    const current = projectRef.current
    const source = current.furniture.find((item) => item.id === selectedId)
    if (!source) return
    if (current.furniture.length >= maxFurnitureCount) {
      setNotice(
        `가구는 최대 ${maxFurnitureCount}개까지 배치할 수 있어요.`,
        "critical"
      )
      return
    }

    const rooms = current.room?.rooms ?? []
    const sourceIndex = roomForFurniture(rooms, source)
    const room = rooms[destinationIndex ?? sourceIndex]
    if (
      destinationIndex !== undefined &&
      (!room || destinationIndex === sourceIndex)
    )
      return
    if (rooms.length > 0 && !room) {
      setNotice("원본 가구를 방 안으로 옮긴 뒤 복사해 주세요.", "critical")
      return
    }
    const [x, z] =
      destinationIndex !== undefined && room
        ? roomCenter(room)
        : [source.x, source.z]
    const independent = { ...source, id: crypto.randomUUID(), x, z }
    delete independent.locked
    const copy = findFreePlacement(current, independent, room)
    if (!copy) {
      setNotice(
        `${destinationIndex === undefined ? "이 방" : room.name}에는 가구를 복사할 자리가 없어요.`,
        "critical"
      )
      return
    }
    commitFurniture([...current.furniture, copy])
    setSelectedId(copy.id)
    setNotice(
      destinationIndex === undefined
        ? `${withObjectParticle(source.name)} 복사했어요.`
        : `${withObjectParticle(source.name)} ${room.name}에 복사했어요.`
    )
    return copy
  }

  function flipSelected(axis: "flipX" | "flipZ") {
    const furniture = projectRef.current.furniture
    const current = furniture.find((item) => item.id === selectedId)
    if (!current || current.locked) return
    commitFurniture(
      furniture.map((item) =>
        item.id === current.id ? { ...item, [axis]: !item[axis] } : item
      )
    )
  }

  function changeSelectedKallaxColor(catalogId: string) {
    const furniture = projectRef.current.furniture
    const current = furniture.find((item) => item.id === selectedId)
    if (!current || current.locked || current.catalogId === catalogId) return
    const color = kallaxColorOptions(current.catalogId).find(
      ({ item }) => item.id === catalogId
    )?.item
    if (!color) return
    commitFurniture(
      furniture.map((item) =>
        item.id === current.id
          ? {
              ...item,
              catalogId: color.id,
              name: color.name,
              color: color.color,
            }
          : item
      )
    )
  }

  function toggleSelectedLock() {
    if (!selected) return
    const furniture = projectRef.current.furniture
    commitFurniture(
      furniture.map((item) =>
        item.id === selected.id ? { ...item, locked: !item.locked } : item
      )
    )
  }

  function deleteSelected() {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return
    if (conflictRef.current?.status === "applying") return
    if (!selected || selected.locked) return
    commitFurniture(project.furniture.filter((item) => item.id !== selectedId))
    setSelectedId(null)
  }

  /** 카탈로그 ID나 직접 만든 가구(사진으로 잰 가구)를 빈 자리에 놓습니다. */
  function addFurniture(
    source: string | Furniture,
    position?: [number, number],
    focus?: RoomLabel | null
  ) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return false
    if (conflictRef.current?.status === "applying") return false
    const step = project.furniture.length
    const x = position
      ? round(position[0])
      : round(roomBounds.width * 0.4 + ((step * 0.6) % 1.8))
    const z = position
      ? round(position[1])
      : round(roomBounds.depth * 0.45 + ((step * 0.4) % 1.2))
    const item =
      typeof source === "string"
        ? makeFurniture(source, x, z)
        : { ...source, x, z }
    // A new item never starts on other furniture or in a door's clearance.
    // A quarter turn is tried before giving up.
    const placed =
      findFreePlacement(projectRef.current, item, focus) ??
      findFreePlacement(projectRef.current, { ...item, rotation: 90 }, focus)
    if (!placed) {
      setNotice(
        findFurniturePlacement(projectRef.current, item, focus)
          ? "다른 가구나 문 앞을 피해서 놓을 자리가 없어요. 자리를 비운 뒤 다시 놓아 주세요."
          : "이 가구를 벽과 겹치지 않게 놓을 공간이 없어요.",
        "critical"
      )
      return false
    }
    return commitNewFurniture(placed)
  }

  function dropFurniture(item: Furniture, focus?: RoomLabel | null) {
    if (
      isConfirmationPending(commandReviewRef.current) ||
      conflictRef.current?.status === "applying"
    )
      return false
    if (!canDropFurniture(projectRef.current, item, focus)) {
      setNotice(
        "이 자리에는 놓을 수 없어요. 방 안의 빈자리에 놓아 주세요.",
        "critical"
      )
      return false
    }
    return commitNewFurniture(item)
  }

  function commitNewFurniture(item: Furniture) {
    commitFurniture([...projectRef.current.furniture, item])
    setSelectedId(item.id)
    setNotice(`${withObjectParticle(item.name)} 놓았어요.`)
    return true
  }

  function applyVisibility(
    id: string,
    hidden: boolean
  ): VisibilityEdit | undefined {
    if (!project.furniture.some((item) => item.id === id)) return
    try {
      storeFurnitureVisibility(visibilityScope, id, hidden)
    } catch {
      setNotice(
        "이 브라우저에 표시 설정을 저장하지 못했어요. 저장 공간을 확인한 뒤 다시 시도해 주세요.",
        "critical"
      )
      return
    }
    if (hidden && selectedId === id) setSelectedId(null)
    return { visibility: { scope: visibilityScope, id, hidden: !hidden } }
  }

  function setFurnitureHidden(id: string, hidden: boolean) {
    if (hiddenFurniture.has(id) === hidden) return false
    const inverse = applyVisibility(id, hidden)
    if (!inverse) return false
    setPast((history) => [...history.slice(-29), inverse])
    setFuture([])
    setNotice(
      hidden
        ? "이 브라우저에서 숨겼어요. 배치한 가구 목록에서 다시 표시할 수 있어요."
        : "편집 보기에 다시 표시했어요."
    )
    return true
  }

  function replayEdit(edit: LocalEdit) {
    if ("visibility" in edit) {
      const { scope, id, hidden } = edit.visibility
      if (scope === visibilityScope) return applyVisibility(id, hidden)
      return
    }
    const current = projectRef.current
    if (Array.isArray(edit)) {
      // The API preserves old clients' missing lock fields. Undoing a lock must send an explicit unlock.
      const locked = new Set(
        current.furniture.filter((item) => item.locked).map((item) => item.id)
      )
      const furniture = edit.map((item) =>
        item.locked == null && locked.has(item.id)
          ? { ...item, locked: false }
          : item
      )
      setDraft({ ...current, furniture })
      void persistLayout(furniture)
      return current.furniture
    }
    if (!current.room) return
    void applyRoom(edit.room, true)
    return { room: current.room }
  }

  function undo() {
    if (
      floorLock.current ||
      isConfirmationPending(commandReviewRef.current) ||
      conflictRef.current?.status === "applying"
    )
      return
    const previous = past.at(-1)
    if (!previous) return
    if ("roomFinishes" in previous) {
      void saveFinishEdit(
        (current) => restoreFloorFinishes(current, previous),
        "undo"
      )
      return
    }
    if ("slot" in previous) {
      void moveAcrossFloors(previous.id, previous.slot, "undo")
      return
    }
    const inverse = replayEdit(previous)
    if (!inverse) return
    setFuture((history) => [inverse, ...history])
    setPast((history) => history.slice(0, -1))
  }

  function redo() {
    if (
      floorLock.current ||
      isConfirmationPending(commandReviewRef.current) ||
      conflictRef.current?.status === "applying"
    )
      return
    const next = future[0]
    if (!next) return
    if ("roomFinishes" in next) {
      void saveFinishEdit(
        (current) => restoreFloorFinishes(current, next),
        "redo"
      )
      return
    }
    if ("slot" in next) {
      void moveAcrossFloors(next.id, next.slot, "redo")
      return
    }
    const inverse = replayEdit(next)
    if (!inverse) return
    setPast((history) => [...history, inverse])
    setFuture((history) => history.slice(1))
  }

  function editFinishes(edit: (room: RoomModel) => RoomModel) {
    const current = projectRef.current.room
    if (
      !current ||
      isConfirmationPending(commandReviewRef.current) ||
      conflictRef.current ||
      recoveryOperationRef.current
    )
      return
    const next = edit(current)
    if (next === current) return
    setPast((history) => [...history.slice(-29), { room: current }])
    setFuture([])
    return applyRoom(next, true)
  }

  function setFinish(index: number | null, surface: Surface, id: string) {
    return editFinishes((room) => finishSelection(room, index, surface, id))
  }

  function saveFinishEdit(
    edit: (current: Project) => { project: Project; original: FloorFinishEdit },
    history: "record" | "undo" | "redo"
  ) {
    let inverse: FloorFinishEdit
    return changeFloor(
      (current) => {
        const result = edit(current)
        inverse = result.original
        return result.project
      },
      true,
      () => recordFloorEdit(inverse, history)
    )
  }

  function setPaletteFinish(
    index: number | null,
    surface: Surface,
    id: string,
    scope: FinishScope
  ) {
    if ((projectRef.current.floors?.length ?? 0) < 2)
      return setFinish(scope === "room" ? index : null, surface, id)
    return saveFinishEdit(
      (current) => applyFloorFinishes(current, scope, index, surface, id),
      "record"
    )
  }

  function importLocalFinishes() {
    try {
      return editFinishes(importRecentFinishes)
    } catch (error) {
      setNotice(
        error instanceof Error &&
          !(error instanceof SyntaxError) &&
          !(error instanceof DOMException)
          ? error.message
          : "최근 도면을 읽을 수 없어요.",
        "critical"
      )
    }
  }

  async function handleSave() {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return
    if (conflictRef.current) {
      setConflict({ ...conflictRef.current, open: true })
      return
    }
    const queue = currentQueue()
    setBusy("save")
    try {
      const pendingRoom = pendingRoomRef.current
      if (
        pendingRoom &&
        pendingRoom === projectRef.current.room &&
        !(await applyRoom(pendingRoom, true))
      )
        return
      await persistLayout(projectRef.current.furniture)
      if (!isCurrent(queue)) return
      setNotice(
        isServerMode ? "저장했어요." : "이 브라우저에 저장했어요.",
        "positive"
      )
    } catch {
      // persistLayout reports the failure and provides the retry action.
    } finally {
      if (isCurrent(queue)) {
        setBusy((current) => (current === "save" ? null : current))
      }
    }
  }

  async function changeFloor(
    change: (project: Project) => Project,
    persist: boolean,
    onSaved?: () => void
  ) {
    if (
      floorLock.current ||
      busy ||
      commandOperationRef.current ||
      conflictRef.current ||
      saveFailureRef.current ||
      isConfirmationPending(commandReviewRef.current) ||
      transientBaseRef.current ||
      pendingRoomRef.current
    ) {
      setNotice(
        "편집 중인 내용을 저장하거나 취소한 뒤 층을 바꿔 주세요.",
        "critical"
      )
      return false
    }
    const queue = currentQueue()
    floorLock.current = true
    setFloorChanging(true)
    try {
      await queue.whenIdle()
      if (
        !isCurrent(queue) ||
        saveFailureRef.current ||
        conflictRef.current ||
        !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
      ) {
        setNotice("현재 층의 변경을 저장한 뒤 다시 시도해 주세요.", "critical")
        return false
      }
      const next = change(projectRef.current)
      if (next === projectRef.current) return true
      let selected: Project
      if (persist) {
        selected = await queue.run("floors", async (base) => {
          const saved = await saveFloors({ ...next, revision: base.revision })
          return { project: saved, result: saved }
        })
      } else {
        selected = next
        queue.selectFloor(switchFloor(queue.saved, activeFloorId(next)))
      }
      if (!isCurrent(queue)) return false
      const changed =
        activeFloorId(selected) !== activeFloorId(projectRef.current)
      setDraft(selected)
      if (onSaved) onSaved()
      else {
        setSelectedId(null)
        setPast([])
        setFuture([])
      }
      setCommandReview(null)
      if (changed) setEditorEpoch((epoch) => epoch + 1)
      syncSaveState()
      return true
    } catch (error) {
      if (isCurrent(queue)) {
        if (saveFailureKind(error) === "conflict") reportConflict(error)
        else
          setNotice(
            error instanceof Error
              ? error.message
              : "층을 저장하지 못했어요. 다시 시도해 주세요.",
            "critical"
          )
      }
      return false
    } finally {
      floorLock.current = false
      setFloorChanging(false)
    }
  }

  function restoreSaved(noticeId?: number) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return
    if (noticeId !== undefined && !isActiveSaveFailure(noticeId, "rejected"))
      return
    const queue = currentQueue()
    // Snackbar actions can outlive the failure and bypass the disabled toolbar.
    if (queue.busy || saveError !== "rejected") return
    const saved = queue.saved
    const current = projectRef.current
    transientBaseRef.current = null
    setPast((history) => [...history.slice(-29), current.furniture])
    setFuture([])
    setDraft({ ...current, furniture: saved.furniture })
    setSaveError(null)
    saveFailureRef.current = null
    if (!saved.furniture.some((item) => item.id === selectedId))
      setSelectedId(null)
    syncSaveState()
    setNotice("마지막으로 저장한 배치로 되돌렸어요.")
  }

  function isActiveSaveFailure(noticeId: number, kind: SaveError) {
    const failure = saveFailureRef.current
    return Boolean(
      failure &&
      failure.noticeId === noticeId &&
      failure.kind === kind &&
      failure.queue === queueRef.current &&
      !failure.queue.closed &&
      !failure.queue.busy
    )
  }

  function retryFailedSave(noticeId: number) {
    if (!isActiveSaveFailure(noticeId, "network")) return
    void handleSave()
  }

  async function handleChat(
    text: string,
    focus?: Point2[],
    review?: CommandReview,
    furnitureId?: string
  ) {
    if (conflictRef.current || recoveryOperationRef.current) return
    if (
      !text.trim() ||
      busy ||
      floorLock.current ||
      commandOperationRef.current
    )
      return
    const inputError = chatInputError(text)
    if (inputError) {
      setNotice(inputError, "critical")
      return
    }
    if (!review && commandReviewRef.current) return
    const queue = currentQueue()
    if (queue.closed) return
    const engine = assistantEngine
    const abort = new AbortController()
    localAiAbortRef.current = abort
    const operation = Symbol("command")
    commandOperationRef.current = operation
    if (review) setCommandReview({ ...review, status: "applying", error: "" })
    else
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "user", text },
      ])
    setInput("")
    setBusy("chat")
    try {
      const reply = await queue.run("command", async (saved) => {
        if (
          review &&
          (review.baseKey !== commandLayoutKey(saved) ||
            review.baseKey !== commandLayoutKey(projectRef.current))
        )
          throw new CommandReviewExpiredError()
        if (!sameFurniture(saved.furniture, projectRef.current.furniture))
          throw new Error("먼저 배치를 저장한 뒤 다시 요청해 주세요.")
        const confirming = Boolean(review?.response.requiresConfirmation)
        if (
          confirming &&
          review?.status !== "retry" &&
          Date.parse(review!.response.expiresAt ?? "") <= Date.now()
        )
          throw new CommandReviewExpiredError()
        let browserIntent: BrowserIntent | undefined = review?.browserIntent
        let localIntent: LocalLayoutIntent | undefined = review?.localIntent
        // A candidate review always has an index; see localCandidateIndex.
        const selections =
          localIntent && furnitureId
            ? {
                ...review!.intentSelections,
                [review!.candidateIntentIndex!]: furnitureId,
              }
            : review?.intentSelections
        const response = confirming
          ? await executeProjectMutation(
              queryClient,
              confirmCommandMutationOptions(queryClient, saved.id),
              { project: saved, proposalId: review!.response.proposalId! }
            )
          : isServerMode && (localIntent || engine === "ollama")
            ? await (async () => {
                if (!localIntent) {
                  if (isCurrent(queue))
                    setBrowserAiStatus(
                      "이 PC의 Ollama에서 요청을 해석하고 있어요."
                    )
                  const catalog = await fetchFurnitureCatalog(abort.signal)
                  abort.signal.throwIfAborted()
                  localIntent = await requestLocalLayoutIntent(text, {
                    catalog,
                    signal: abort.signal,
                  })
                }
                abort.signal.throwIfAborted()
                if (!isCurrent(queue)) throw new WriteCancelledError()
                setBrowserAiStatus("서버가 배치 제안을 검증하고 있어요.")
                return sendLayoutIntent(
                  saved,
                  localIntent,
                  selections,
                  abort.signal
                )
              })()
            : !isServerMode && (browserIntent || engine === "webgpu")
              ? await (async () => {
                  const intent =
                    browserIntent ??
                    (await import("../browser-ai").then((module) =>
                      module.generateBrowserIntent(saved, text, (status) => {
                        if (isCurrent(queue)) setBrowserAiStatus(status)
                      })
                    ))
                  if (!intent) throw new Error("AI 요청을 해석하지 못했어요.")
                  browserIntent = intent
                  return proposeBrowserIntent(saved, intent, focus, furnitureId)
                })()
              : await executeProjectMutation(
                  queryClient,
                  sendCommandMutationOptions(queryClient, saved.id),
                  { project: saved, message: text, focus, furnitureId }
                )
        if (
          commandLayoutKey({ ...saved, furniture: [] }) !==
          commandLayoutKey({ ...response.project, furniture: [] })
        )
          throw new ApiError(
            "서버의 구조가 바뀌었어요. 최신 내용을 확인해 주세요.",
            409,
            false
          )
        if (response.requiresConfirmation || response.candidates?.length) {
          if (
            response.requiresConfirmation &&
            (!response.proposalId ||
              !Number.isFinite(Date.parse(response.expiresAt ?? "")) ||
              !response.proposedCommands?.length)
          )
            throw new Error(
              "확인할 제안이 올바르지 않아요. 다시 요청해 주세요."
            )
          if (isCurrent(queue))
            setCommandReview({
              response,
              message: text,
              focus,
              ...(browserIntent ? { browserIntent } : {}),
              ...(localIntent
                ? {
                    localIntent,
                    intentSelections: selections,
                    candidateIntentIndex: localCandidateIndex(
                      localIntent,
                      response.reply,
                      response.candidates.length
                    ),
                  }
                : {}),
              baseKey: commandLayoutKey(saved),
              status:
                commandLayoutKey(saved) === commandLayoutKey(projectRef.current)
                  ? "ready"
                  : "stale",
              error: "",
            })
          return { project: saved, result: response.reply }
        }
        const result =
          isServerMode || confirming
            ? response.project
            : sameFurniture(saved.furniture, response.project.furniture)
              ? saved
              : await executeProjectMutation(
                  queryClient,
                  saveProjectMutationOptions(queryClient, saved.id),
                  response.project
                )
        // Preview/no-op responses have not written anything to local storage.
        if (isCurrent(queue)) {
          const rebase = (furniture: Furniture[]) =>
            mergeFurniture(saved.furniture, result.furniture, furniture)
          queue.rebasePendingLayouts(rebase)
          const draft = projectRef.current
          const next = rebase(draft.furniture)
          if (!sameFurniture(draft.furniture, next)) {
            setPast((history) => [...history.slice(-29), draft.furniture])
            setFuture([])
          }
          setCommandReview(null)
          setDraft({
            ...draft,
            furniture: next,
            updatedAt: result.updatedAt,
          })
        }
        return { project: result, result: response.reply }
      })
      if (!isCurrent(queue)) return
      setMessages((current) => [
        ...current,
        { id: crypto.randomUUID(), role: "assistant", text: reply },
      ])
    } catch (error) {
      if (!isCurrent(queue)) return
      if (saveFailureKind(error) === "conflict") {
        reportConflict(error)
        return
      }
      if (review) {
        const stale =
          error instanceof CommandReviewExpiredError ||
          error instanceof WriteSkippedError ||
          (error instanceof ApiError &&
            (error.status === 404 || error.status === 409 || !error.retryable))
        setCommandReview({
          ...review,
          status: stale ? "stale" : "retry",
          error: stale
            ? "배치가 바뀌었거나 제안을 적용할 수 없어요. 다시 요청해 주세요."
            : "결과를 받지 못했어요. 같은 요청으로 다시 확인해 주세요.",
        })
        return
      }
      if (abort.signal.aborted) {
        setInput((current) => current || text)
        setNotice("모델 요청을 중단했어요. 배치는 그대로예요.")
        return
      }
      setInput((current) => current || text)
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text:
            error instanceof Error
              ? error.message
              : "요청을 처리하지 못했어요. 다시 시도해 주세요.",
        },
      ])
    } finally {
      if (localAiAbortRef.current === abort) localAiAbortRef.current = null
      if (commandOperationRef.current === operation) {
        commandOperationRef.current = null
        if (isCurrent(queue)) {
          setBrowserAiStatus("")
          setBusy((current) => (current === "chat" ? null : current))
        }
      }
    }
  }

  function cancelCommandReview() {
    if (
      commandOperationRef.current ||
      isConfirmationPending(commandReviewRef.current)
    )
      return
    setCommandReview(null)
  }

  function validCommandReview() {
    const review = commandReviewRef.current
    if (
      !review ||
      review.status === "applying" ||
      review.status === "stale" ||
      commandOperationRef.current
    )
      return null
    if (
      review.baseKey !== commandLayoutKey(projectRef.current) ||
      (review.status !== "retry" &&
        review.response.expiresAt &&
        Date.parse(review.response.expiresAt) <= Date.now())
    ) {
      setCommandReview({
        ...review,
        status: "stale",
        error: "배치가 바뀌었거나 제안이 만료됐어요. 다시 요청해 주세요.",
      })
      return null
    }
    return review
  }

  function confirmCommandReview() {
    const review = validCommandReview()
    if (!review?.response.requiresConfirmation) return
    void handleChat(review.message, review.focus, review)
  }

  function chooseCommandCandidate(furnitureId: string) {
    const review = validCommandReview()
    if (
      !review ||
      !review.response.candidates.some(
        (item) => item.furnitureId === furnitureId
      )
    )
      return
    void handleChat(review.message, review.focus, review, furnitureId)
  }

  function requestCommandAgain() {
    const review = commandReviewRef.current
    if (
      !review ||
      commandOperationRef.current ||
      busy ||
      isConfirmationPending(review)
    )
      return
    setCommandReview(null)
    void handleChat(review.message, review.focus)
  }

  function applyFloorPlanResult(resolved: Project) {
    setDraft({
      ...projectRef.current,
      // Server upload status is not a room revision or an analysis result.
      // Only the local demo supplies a sample room as part of its upload flow.
      ...(!isServerMode ? { room: resolved.room } : {}),
      floorPlan: resolved.floorPlan,
      updatedAt: resolved.updatedAt,
    })
  }

  async function handleUpload(file?: File) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return
    if (conflictRef.current || recoveryOperationRef.current) return
    if (!file) return
    if (isServerMode && isUpperFloorActive(projectRef.current)) {
      setNotice(
        "도면 파일은 첫 층에 연결돼요. 이 층의 방은 2D 도면에서 편집할 수 있어요.",
        "critical"
      )
      return
    }
    setNotice("")
    const validationError = validateFloorPlan(file)
    if (validationError) {
      setUploadAttempt({
        file,
        status: "FAILED",
        phase: "UPLOADING",
        progress: 0,
        error: validationError,
        retryable: false,
      })
      return
    }

    const queue = currentQueue()
    setBusy("upload")
    setUploadAttempt({
      file,
      status: "PROCESSING",
      phase: "UPLOADING",
      progress: 18,
      error: "",
      retryable: true,
    })
    try {
      await new Promise((resolve) => window.setTimeout(resolve, 350))
      setUploadAttempt((current) =>
        current?.file === file ? { ...current, progress: 42 } : current
      )
      const uploaded = await queue.run("floor-plan", async (saved) => {
        const response = await executeProjectMutation(
          queryClient,
          uploadPlanMutationOptions(queryClient, saved.id),
          { project: saved, file }
        )
        const result = isServerMode
          ? response
          : await executeProjectMutation(
              queryClient,
              saveProjectMutationOptions(queryClient, saved.id),
              response
            )
        if (
          isServerMode &&
          commandLayoutKey(saved) !== commandLayoutKey(result)
        )
          throw new ApiError("업로드 중 서버 배치가 바뀌었어요.", 409, false)
        return { project: result, result }
      })
      if (!isCurrent(queue)) return
      setUploadAttempt((current) =>
        current?.file === file
          ? { ...current, phase: "CONVERTING", progress: 74 }
          : current
      )
      let resolved = uploaded
      if (isServerMode && uploaded.floorPlan.status === "PROCESSING") {
        for (let attempt = 0; attempt < 10; attempt++) {
          await new Promise((resolve) => window.setTimeout(resolve, 500))
          resolved = await queue.run("floor-plan-status", async (saved) => {
            const latest = await getProject(saved.id)
            if (latest.id !== saved.id)
              throw new Error("다른 프로젝트의 응답이에요.")
            if (
              latest.revision !== undefined &&
              saved.revision !== undefined &&
              latest.revision < saved.revision
            )
              throw new Error("이전 버전의 처리 상태는 적용하지 않았어요.")
            if (commandLayoutKey(latest) !== commandLayoutKey(saved))
              throw new ApiError("다른 곳에서 배치가 바뀌었어요.", 409, false)
            return { project: latest, result: latest }
          })
          if (!isCurrent(queue)) return
          setUploadAttempt((current) =>
            current?.file === file
              ? { ...current, progress: resolved.floorPlan.progress }
              : current
          )
          if (resolved.floorPlan.status !== "PROCESSING") break
        }
      }
      applyFloorPlanResult(resolved)
      setUploadAttempt(null)
      setNotice(
        resolved.floorPlan.status === "READY"
          ? isServerMode
            ? "도면 파일 처리가 끝났어요. 현재 집 구조는 그대로예요."
            : "도면을 올렸어요. 로컬 데모에서는 예제 집 구조를 보여 드려요."
          : resolved.floorPlan.status === "FAILED"
            ? "도면을 읽지 못했어요. 도면 파일에서 다른 파일을 올려 주세요."
            : "도면을 올렸어요. 도면 파일에서 처리 상태를 확인할 수 있어요.",
        resolved.floorPlan.status === "FAILED" ? "critical" : "default"
      )
    } catch (error) {
      if (!isCurrent(queue)) return
      if (saveFailureKind(error) === "conflict") reportConflict(error)
      const message =
        error instanceof Error
          ? error.message
          : "도면을 올리지 못했어요. 다시 시도해 주세요."
      setUploadAttempt((current) =>
        current?.file === file
          ? { ...current, status: "FAILED", error: message }
          : current
      )
    } finally {
      if (isCurrent(queue)) setBusy(null)
    }
  }

  function retryUpload() {
    if (uploadAttempt?.status !== "FAILED" || !uploadAttempt.retryable) return
    void handleUpload(uploadAttempt.file)
  }

  function enterManagedProject(saved: Project) {
    navigationRef.current += 1
    void closeQueue()
    activeProjectIdRef.current = saved.id
    if (isServerMode) rememberActiveProject(saved.id)
    queryClient.setQueryData(projectKeys.detail(saved.id), saved)
    openProject(saved)
    setMessages(initialMessages)
    setProjectLoad({ status: "ready", message: "" })
  }

  async function openManagedProject(id: string) {
    if (isConfirmationPending(commandReviewRef.current)) return false
    const navigation = (navigationRef.current += 1)
    await closingFor(id)
    const saved = isServerMode
      ? await queryClient.fetchQuery({
          ...projectQueryOptions(id),
          staleTime: 0,
          retry: false,
        })
      : getLocalProject(id)
    if (
      navigation !== navigationRef.current ||
      isConfirmationPending(commandReviewRef.current)
    )
      return false
    if (id === projectRef.current.id && conflictRef.current) {
      const queue = currentQueue()
      const hasDraft =
        pendingRoomRef.current ||
        transientBaseRef.current ||
        !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
      if (
        hasDraft &&
        !window.confirm(
          "최신 서버 내용을 불러오면 저장하지 않은 편집이 사라져요. 계속할까요?"
        )
      )
        return false
    } else if (!confirmLeave()) return false
    const opened = isServerMode
      ? saved
      : await activateLocalProject(saved, currentQueue().saved, {
          existing: true,
          isCurrent: () => navigation === navigationRef.current,
        })
    if (navigation !== navigationRef.current) return false
    enterManagedProject(opened)
    return opened
  }

  async function renameManagedProject(name: string) {
    if (isConfirmationPending(commandReviewRef.current)) return false
    const queue = currentQueue()
    try {
      const updated = await queue.run("rename", async (saved) => {
        const renamed = isServerMode
          ? await renameServerProject(saved, name)
          : await saveLocalProject({
              ...saved,
              name,
              updatedAt: new Date().toISOString(),
            })
        return { project: renamed, result: renamed }
      })
      if (!isCurrent(queue)) return false
      setDraft({
        ...projectRef.current,
        name: updated.name,
        revision: queue.saved.revision,
        updatedAt: updated.updatedAt,
      })
      queryClient.setQueryData(projectKeys.detail(updated.id), updated)
      queryClient.removeQueries({ queryKey: projectKeys.list, exact: true })
      return true
    } catch (error) {
      if (isCurrent(queue) && saveFailureKind(error) === "conflict")
        reportConflict(error, false)
      throw error
    }
  }

  async function copyManagedProject(name: string) {
    if (isConfirmationPending(commandReviewRef.current)) return false
    const queue = currentQueue()
    const copy = await queue.run("copy", async (saved) => {
      if (pendingRoomRef.current)
        throw new Error("편집한 구조를 먼저 적용한 뒤 사본을 만들어 주세요.")
      if (
        transientBaseRef.current ||
        !sameFurniture(projectRef.current.furniture, saved.furniture)
      )
        throw new Error("가구 배치를 저장한 뒤 사본을 만들어 주세요.")
      const copied = isServerMode
        ? await copyServerProject(saved, name)
        : await activateLocalProject(
            {
              ...structuredClone(saved),
              id: crypto.randomUUID(),
              name:
                name ||
                (projectNameError(saved.name + " 사본")
                  ? "프로젝트 사본"
                  : saved.name + " 사본"),
              updatedAt: new Date().toISOString(),
            },
            saved,
            { isCurrent: () => isCurrent(queue) }
          )
      return { project: saved, result: copied }
    })
    if (!isCurrent(queue)) return false
    enterManagedProject(copy)
    queryClient.removeQueries({ queryKey: projectKeys.list, exact: true })
    return copy
  }

  async function handleCreate(name: string, room?: RoomModel) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return false
    const trimmedName = name.trim()
    if (!trimmedName) return false
    const inputError = projectNameError(trimmedName)
    if (inputError) {
      setNotice(inputError, "critical")
      return false
    }
    if (!confirmLeave()) return false
    const navigation = navigationRef.current
    setBusy("create")
    try {
      const created = await createProjectMutation.mutateAsync(
        room ? { name: trimmedName, room } : trimmedName
      )
      // The user opened another project while this one was being created.
      if (navigationRef.current !== navigation) return false
      if (!isServerMode)
        await activateLocalProject(created, currentQueue().saved, {
          isCurrent: () => navigation === navigationRef.current,
        })
      if (navigationRef.current !== navigation) return false
      navigationRef.current += 1
      if (isServerMode) {
        activeProjectIdRef.current = created.id
        rememberActiveProject(created.id)
        setProjectLoad({ status: "ready", message: "" })
      }
      void closeQueue()
      openProject(created)
      setMessages(initialMessages)
      setLeftTab("furniture")
      setNotice(
        room
          ? "공개 도면을 새 프로젝트에 저장했어요."
          : "새 프로젝트를 만들었어요. 먼저 집 구조를 잡아 주세요."
      )
      return true
    } catch (error) {
      if (navigationRef.current !== navigation) return false
      setNotice(
        error instanceof Error
          ? error.message
          : "프로젝트를 만들지 못했어요. 다시 시도해 주세요.",
        "critical"
      )
      return false
    } finally {
      setBusy(null)
    }
  }

  function openSampleProject(onOpened?: () => void) {
    if (
      isConfirmationPending(commandReviewRef.current) ||
      (isServerMode && authRequired)
    )
      return
    if (
      isServerMode &&
      projectLoad.status === "ready" &&
      projectRef.current.id !== sampleProject.id
    ) {
      const opening = openManagedProject(sampleProject.id)
      const navigation = navigationRef.current
      void opening
        .then((opened) => {
          if (opened) onOpened?.()
        })
        .catch((error: unknown) => {
          if (navigationRef.current !== navigation) return
          if (error instanceof ApiError && error.status === 404) {
            setNotice("예제 집을 찾을 수 없어요.", "default")
            return
          }
          setNotice("예제 집을 불러오지 못했어요.", "critical", {
            retry: () => {
              if (navigationRef.current === navigation)
                openSampleProject(onOpened)
            },
          })
        })
      return
    }
    if (!confirmLeave()) return
    if (isServerMode) {
      void loadServerProject(sampleProject.id, undefined, onOpened)
      return
    }
    const navigation = ++navigationRef.current
    const sample = {
      ...structuredClone(sampleProject),
      id: crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
    }
    void activateLocalProject(sample, currentQueue().saved, {
      isCurrent: () => navigation === navigationRef.current,
    })
      .then((saved) => {
        if (navigation !== navigationRef.current) return
        enterManagedProject(saved)
        setNotice("예제 집을 열었어요.")
        onOpened?.()
      })
      .catch((error: unknown) => {
        if (navigation === navigationRef.current)
          setNotice(
            error instanceof Error ? error.message : "예제 집을 열지 못했어요.",
            "critical"
          )
      })
  }

  async function removeManagedLocalProject(id: string) {
    if (isServerMode || isConfirmationPending(commandReviewRef.current))
      return false
    const current = projectRef.current
    if (current.id === id && !confirmLeave()) return false
    const next = await deleteLocalProject(id, current)
    if (next) enterManagedProject(next)
    queryClient.removeQueries({ queryKey: projectKeys.detail(id), exact: true })
    await queryClient.invalidateQueries({ queryKey: projectKeys.list })
    return next ?? true
  }

  async function applyRoom(room: RoomModel, finishEdit = false) {
    if (floorLock.current || isConfirmationPending(commandReviewRef.current))
      return false
    if (conflictRef.current || recoveryOperationRef.current) {
      if (conflictRef.current?.status !== "applying")
        pendingRoomRef.current = room
      if (conflictRef.current)
        setConflict({ ...conflictRef.current, open: true })
      return false
    }
    pendingRoomRef.current = room
    if (finishEdit) setDraft({ ...projectRef.current, room })
    setNotice("")
    const queue = currentQueue()
    try {
      await queue.run("room", async (saved) => {
        const updated = await executeProjectMutation(
          queryClient,
          saveRoomMutationOptions(queryClient, saved.id),
          { project: saved, room }
        )
        if (isCurrent(queue) && pendingRoomRef.current === room) {
          setDraft({
            ...projectRef.current,
            room: updated.room,
            updatedAt: updated.updatedAt,
          })
        }
        return { project: updated, result: updated }
      })
      if (!isCurrent(queue)) return false
      if (pendingRoomRef.current !== room) return true
      pendingRoomRef.current = null
      if (!finishEdit) {
        setPast((history) => history.filter(Array.isArray))
        setFuture((history) => history.filter(Array.isArray))
      }
      syncSaveState()
      setNotice(
        finishEdit ? "마감재를 저장했어요." : "구조를 저장했어요.",
        "positive"
      )
      return true
    } catch (error) {
      if (!isCurrent(queue)) return false
      if (saveFailureKind(error) === "conflict") {
        reportConflict(error)
        return false
      }
      if (finishEdit && pendingRoomRef.current === room) {
        syncSaveState()
        setNotice(
          "마감재를 저장하지 못했어요. 저장 버튼을 눌러 다시 시도해 주세요.",
          "critical"
        )
        return false
      }
      setNotice(
        error instanceof Error
          ? error.message
          : "구조를 저장하지 못했어요. 다시 시도해 주세요.",
        "critical"
      )
      return false
    }
  }

  function exportProject() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(canonicalProject(project), null, 2)], {
        type: "application/json",
      })
    )
    const anchor = document.createElement("a")
    anchor.href = url
    anchor.download = `${project.name}-layout.json`
    anchor.click()
    URL.revokeObjectURL(url)
    setNotice("배치를 JSON 파일로 내보냈어요.")
  }

  const rememberRoomDraft = useCallback(
    function rememberRoomDraft(room: RoomModel | null) {
      if (floorLock.current || isConfirmationPending(commandReviewRef.current))
        return
      if (conflictRef.current?.status === "applying") return
      pendingRoomRef.current = room
      currentQueue()
      syncSaveState()
    },
    [currentQueue, syncSaveState]
  )

  async function loadConflictLatest() {
    const current = conflictRef.current
    const queue = currentQueue()
    if (!current || recoveryOperationRef.current || queue.busy) return
    const operation = Symbol("load-conflict")
    recoveryOperationRef.current = operation
    setConflict({ ...current, latest: undefined, status: "loading", error: "" })
    try {
      // Preview only. Do not cache or adopt this revision until the user chooses a recovery action.
      const remote = await getProject(queue.projectId)
      const selected = activeFloorId(queue.saved)
      const floorMissing = !floorList(remote).some(
        (floor) => floor.id === selected
      )
      const latest = projectOnFloor(remote, selected)
      if (!isCurrent(queue) || recoveryOperationRef.current !== operation)
        return
      if (
        latest.id !== queue.projectId ||
        (latest.revision ?? -1) < (queue.saved.revision ?? 0)
      )
        throw new Error("최신 프로젝트를 확인할 수 없어요. 다시 확인해 주세요.")
      setConflict({
        ...current,
        latest,
        floorMissing,
        status: "idle",
        error: floorMissing
          ? "서버에서 이 층을 삭제했어요. 다른 층에 초안을 적용할 수 없어요."
          : "",
      })
    } catch (error) {
      if (isCurrent(queue) && recoveryOperationRef.current === operation)
        setConflict({
          ...current,
          latest: undefined,
          status: "idle",
          error:
            error instanceof Error
              ? error.message
              : "최신 내용을 불러오지 못했어요.",
        })
    } finally {
      if (recoveryOperationRef.current === operation)
        recoveryOperationRef.current = null
    }
  }

  function discardConflictDraft() {
    const latest = conflictRef.current?.latest
    if (!latest || recoveryOperationRef.current || currentQueue().busy) return
    if (
      !window.confirm(
        "화면의 미저장 변경을 버리고 확인한 서버 내용으로 바꿀까요?"
      )
    )
      return
    void closeQueue()
    openProject(latest)
    setNotice("확인한 서버 내용을 불러왔어요.")
  }

  async function reapplyConflictDraft() {
    const current = conflictRef.current
    const queue = currentQueue()
    if (
      !current?.latest ||
      current.floorMissing ||
      recoveryOperationRef.current ||
      queue.busy
    )
      return
    const operation = Symbol("reapply-conflict")
    const furniture = mergeFurniture(
      current.base.furniture,
      current.latest.furniture,
      projectRef.current.furniture
    )
    const room = pendingRoomRef.current
    recoveryOperationRef.current = operation
    setConflict({ ...current, status: "applying", error: "" })
    setDraft({
      ...projectRef.current,
      furniture,
    })
    queue.resumeWith(current.latest)
    try {
      if (room) {
        await queue.run("recover-room", async (saved) => {
          const updated = await executeProjectMutation(
            queryClient,
            saveRoomMutationOptions(queryClient, saved.id),
            { project: saved, room }
          )
          if (isCurrent(queue)) {
            pendingRoomRef.current = null
            setDraft({ ...projectRef.current, room: updated.room })
          }
          return { project: updated, result: updated }
        })
      }
      await queue.saveLayout(furniture)
      if (!isCurrent(queue) || recoveryOperationRef.current !== operation)
        return
      setDraft(queue.saved)
      setPast([])
      setFuture([])
      transientBaseRef.current = null
      setSaveError(null)
      saveFailureRef.current = null
      setConflict(null)
      syncSaveState()
      setNotice("내 변경을 서버 내용에 적용했어요.", "positive")
    } catch (error) {
      if (!isCurrent(queue) || recoveryOperationRef.current !== operation)
        return
      // A room write may already have succeeded. Keep that confirmed base and the remaining furniture intent.
      queue.suspend(new ApiError("복구 결과를 다시 확인해 주세요.", 409, false))
      setSaveError("conflict")
      setConflict({
        base: queue.saved,
        status: "idle",
        open: true,
        error:
          error instanceof Error
            ? error.message
            : "복구하지 못했어요. 최신 내용을 다시 확인해 주세요.",
      })
      setDirty(true)
    } finally {
      if (recoveryOperationRef.current === operation)
        recoveryOperationRef.current = null
    }
  }

  return {
    project,
    activeFloorId: activeFloorId(project),
    floors: floorList(project),
    floorChanging,
    selectFloor: (id: string) => changeFloor((p) => switchFloor(p, id), false),
    addFloor: (options: { copyOutline: boolean }) =>
      changeFloor((p) => {
        const next = addFloor(p, options)
        return switchFloor(next.project, next.floorId)
      }, true),
    renameFloor: (id: string, name: string) =>
      changeFloor((p) => renameFloor(p, id, name), true),
    moveFloor: (id: string, direction: -1 | 1) =>
      changeFloor((p) => moveFloor(p, id, direction), true),
    setFloorHeight: (id: string, height: number) =>
      changeFloor((p) => setFloorHeight(p, id, height), true),
    deleteFloor: (id: string) => changeFloor((p) => deleteFloor(p, id), true),
    editorEpoch,
    roomBounds,
    applyRoom,
    rememberRoomDraft,
    projectLoad,
    selected,
    selectedId,
    mode,
    category,
    leftTab,
    messages,
    assistantEngine,
    browserAiStatus,
    editingLocked,
    setAssistantEngine,
    stopBrowserAi: () => {
      if (assistantEngine === "ollama") localAiAbortRef.current?.abort()
      else void import("../browser-ai").then((module) => module.stopBrowserAi())
    },
    commandReview,
    cancelCommandReview,
    confirmCommandReview,
    chooseCommandCandidate,
    requestCommandAgain,
    input,
    notice,
    busy,
    uploadAttempt,
    dirty,
    saving,
    conflict,
    loadConflictLatest,
    discardConflictDraft,
    reapplyConflictDraft,
    reviewConflict: () => {
      if (conflictRef.current)
        setConflict({ ...conflictRef.current, open: true })
    },
    dismissConflict: () => {
      if (conflictRef.current?.status === "idle")
        setConflict({ ...conflictRef.current, open: false })
    },
    saveFailed: saveError !== null,
    saveRejected: saveError === "rejected",
    canUndo: !editingLocked && past.length > 0,
    canRedo: !editingLocked && future.length > 0,
    retryProjectLoad: () => void loadStartupProject(),
    openSampleProject,
    exportProject,
    saveProject: () => void handleSave(),
    retryFailedSave,
    restoreSavedProject: restoreSaved,
    setLeftTab,
    setCategory,
    setFinish,
    setPaletteFinish,
    importLocalFinishes: isServerMode ? undefined : importLocalFinishes,
    addFurniture,
    dropFurniture,
    duplicateSelected: () => copySelectedToRoom(),
    copySelectedToRoom,
    arraySelected,
    retryUpload,
    setMode,
    undo,
    redo,
    reportFullscreenError: () =>
      setNotice("전체 화면으로 바꾸지 못했어요.", "critical"),
    selectFurniture,
    moveFurniture,
    constrainPose,
    placeFurniture,
    previewSelected: (update: Partial<Furniture>) => {
      if (selectedId) return previewFurniture(selectedId, update)
      return false
    },
    commitPreview,
    setInput,
    sendMessage: (text: string, focus?: Point2[]) =>
      void handleChat(text, focus),
    editSelectedPhotoFurniture,
    updateSelected,
    moveSelectedToRoom,
    moveSelectedToFloor,
    deleteSelected,
    flipSelected,
    changeSelectedKallaxColor,
    toggleSelectedLock,
    hiddenFurniture,
    setFurnitureHidden,
    dismissNotice,
    uploadFloorPlan: (file?: File) => void handleUpload(file),
    createProject: handleCreate,
    openManagedProject,
    renameManagedProject,
    copyManagedProject,
    removeManagedLocalProject,
  }
}
