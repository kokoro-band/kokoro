import { finishCatalog, type Surface } from "../room-finishes"
import {
  editFurniture,
  pasteFurniture,
  translateSelection,
  type SelectionAction,
} from "@/features/editing/furniture-edits"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  authRequired,
  currentSession,
  subscribeSession,
} from "@/lib/auth-session"
import { ApiError } from "@/lib/http-client"
import { commandLayoutKey, CommandReviewExpiredError } from "../command-review"
import { proposeBrowserIntent } from "../browser-ai-command"
import { requestLocalLayoutIntent, type LocalLayoutIntent } from "../local-ai"
import type { BrowserIntent } from "../browser-ai-intent"

import {
  applyPlanPoses,
  type PlanPoseTransform,
} from "@/features/home/plan-transform"
import { initialMessages, sampleProject } from "@/features/studio/data"
import {
  isServerMode,
  fetchFurnitureCatalog,
  sendLayoutIntent,
  forgetActiveProject,
  getProject,
  renameServerProject,
  copyServerProject,
  listProjects,
  makeFurniture,
  readActiveProjectId,
  readSavedProjectWithRecovery,
  rememberActiveProject,
} from "@/features/studio/project-api"
import {
  confirmCommandMutationOptions,
  createProjectMutationOptions,
  executeProjectMutation,
  projectKeys,
  projectQueryOptions,
  saveFloorsMutationOptions,
  saveProjectMutationOptions,
  saveRoomMutationOptions,
  sendCommandMutationOptions,
  uploadPlanMutationOptions,
} from "@/features/studio/project-queries"
import { readLocalProject } from "@/features/studio/local-project-store"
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
  activeFloorId,
  addFloor as withAddedFloor,
  canonicalProject,
  deleteFloor as withoutFloor,
  floorList,
  moveFloor as withMovedFloor,
  projectOnFloor,
  renameFloor as withRenamedFloor,
  setFloorHeight as withFloorHeight,
  switchFloor,
} from "@/features/studio/floors"
import {
  finishSnapshot,
  mergeFinishes,
  restoreFinishes,
  sameFinishes,
  withRoomFinish,
  type FinishSnapshot,
} from "@/features/studio/room-finishes"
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
import type {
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
import { takeAssistantDraft } from "@/features/assistant/draft"

export type Notice = {
  id: number
  text: string
  tone: "default" | "positive" | "critical"
  action?: "retrySave" | "restoreSaved"
}

type SaveError = "network" | "rejected" | "conflict"

export type ProjectConflict = {
  base: Project
  latest?: Project
  status: "idle" | "loading" | "applying"
  error: string
  open: boolean
  /** The edited floor is gone on the server, so only discarding is safe. */
  floorMissing?: boolean
  finishBase?: RoomModel
}

/**
 * One undo step. `{ floor }` records a floor switch: undoing it returns to
 * that floor, so every other step is replayed on the floor it was made on.
 */
type HistoryEntry =
  | Furniture[]
  | { finishes: FinishSnapshot }
  | { groups: string[][] }
  | { floor: string }

/**
 * Keeps furniture layouts and floor switches after a structure change.
 * `transform` applies only to layouts of the selected floor. History is read
 * from the nearest step outward to know which floor each layout belongs to.
 */
function keepLayoutHistory(
  nearestFirst: HistoryEntry[],
  selectedFloor: string,
  transform?: (layout: Furniture[]) => Furniture[]
) {
  let owner = selectedFloor
  return nearestFirst.flatMap((entry): HistoryEntry[] => {
    if ("floor" in entry) {
      owner = entry.floor
      return [entry]
    }
    if (!Array.isArray(entry)) return []
    return [transform && owner === selectedFloor ? transform(entry) : entry]
  })
}

function keepPastLayouts(
  past: HistoryEntry[],
  selectedFloor: string,
  transform?: (layout: Furniture[]) => Furniture[]
) {
  return keepLayoutHistory(
    [...past].reverse(),
    selectedFloor,
    transform
  ).reverse()
}

/** Wait this long without another notice before announcing an autosave. */
const autosaveNoticeQuietMs = 45_000

const maxFloorPlanBytes = 15 * 1024 * 1024
const supportedFloorPlanTypes = ["application/pdf", "image/png", "image/jpeg"]

function storedKey(project: Project) {
  const stored = canonicalProject(project)
  return JSON.stringify([
    stored.id,
    stored.dimensions,
    stored.room,
    stored.furniture,
    stored.floors,
  ])
}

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

export function useStudioController(projectId?: string) {
  const [initial] = useState(() =>
    isServerMode
      ? { project: structuredClone(sampleProject), recovery: null }
      : readSavedProjectWithRecovery(projectId)
  )
  const [project, setProject] = useState<Project>(initial.project)
  const [projectLoad, setProjectLoad] = useState<ProjectLoadState>(
    isServerMode
      ? { status: "loading", message: "" }
      : { status: "ready", message: "" }
  )
  const [selection, setSelection] = useState<string[]>([])
  const selectionRef = useRef(selection)
  const selectFurnitureMany = useCallback((ids: string[]) => {
    selectionRef.current = ids
    setSelection(ids)
  }, [])
  const setSelectedId = useCallback(
    (id: string | null) => {
      selectFurnitureMany(id ? [id] : [])
    },
    [selectFurnitureMany]
  )
  const [clipboard, setClipboard] = useState<Furniture[]>([])
  const [groups, setGroups] = useState<string[][]>([])
  const groupsRef = useRef(groups)
  const updateGroups = useCallback((next: string[][]) => {
    groupsRef.current = next
    setGroups(next)
  }, [])
  const hiddenIdsRef = useRef<Set<string> | undefined>(undefined)
  const [hiddenFurniture, setHiddenFurniture] = useState(
    () => new Map<string, Set<string>>()
  )
  const [mode, setMode] = useState<ViewMode>("3d")
  const [category, setCategory] = useState<Category>("전체")
  const [leftTab, setLeftTab] = useState<"furniture" | "placed">("furniture")
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages)
  const [assistantEngine, setAssistantEngine] = useState<
    "rules" | "webgpu" | "ollama"
  >("rules")
  const [browserAiStatus, setBrowserAiStatus] = useState("")
  const [input, setInput] = useState(() =>
    projectId ? takeAssistantDraft(projectId) : ""
  )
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
  const [applyingPlan, setApplyingPlan] = useState(false)
  const floorChangeRef = useRef(false)
  const uploadingRef = useRef(false)
  const [floorChanging, setFloorChanging] = useState(false)
  const editingLocked =
    applyingPlan || floorChanging || isConfirmationPending(commandReview)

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
  const [initialNoticeAt] = useState(() => (initial.recovery ? Date.now() : 0))
  const lastNoticeAtRef = useRef(initialNoticeAt)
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
  const [past, setPast] = useState<HistoryEntry[]>([])
  const [future, setFuture] = useState<HistoryEntry[]>([])
  const [ghostFloors, setGhostFloors] = useState(true)
  const [dirty, setDirty] = useState(false)
  const [editorEpoch, setEditorEpoch] = useState(0)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<SaveError | null>(null)
  const [conflict, setConflictState] = useState<ProjectConflict | null>(null)
  const conflictRef = useRef<ProjectConflict | null>(null)
  const recoveryOperationRef = useRef<symbol | null>(null)
  const pendingRoomRef = useRef<RoomModel | null>(null)
  const pendingRoomPoses = useRef<readonly PlanPoseTransform[] | undefined>(
    undefined
  )
  const pendingFinishRef = useRef<RoomModel | null>(null)
  const structureWriteRef = useRef<RoomModel | null>(null)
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

  const activeProjectIdRef = useRef(
    projectId ??
      readActiveProjectId() ??
      (authRequired ? null : sampleProject.id)
  )
  const startedInitialLoadRef = useRef(false)
  /** The queue holds the server-confirmed snapshot; this ref holds the visible draft. */
  const projectRef = useRef(project)
  const transientBaseRef = useRef<Furniture[] | null>(null)
  const queueRef = useRef<ProjectWriteQueue | null>(null)
  // A newly opened local project has no durable snapshot until its first write.
  const pendingLocalProjectRef = useRef<ProjectWriteQueue | null>(null)
  const closingWritesRef = useRef(new ClosingWrites())
  const mountedRef = useRef(false)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      localAiAbortRef.current?.abort()
      // StrictMode remounts at once; only a real unmount drops queued writes.
      queueMicrotask(() => {
        if (!mountedRef.current) void queueRef.current?.close()
      })
    }
  }, [])
  /** Increases on every project switch so a slower load or create cannot replace a newer project. */
  const navigationRef = useRef(0)
  const layoutPromiseRef = useRef<Promise<Project> | null>(null)
  // Recovery actions belong to a specific failure, not the most recent informational notice.
  const saveFailureRef = useRef<{
    noticeId: number
    queue: ProjectWriteQueue
    kind: SaveError
    resource: "layout" | "finish"
  } | null>(null)

  const selectedIds = selection.filter((id) =>
    project.furniture.some((item) => item.id === id)
  )
  const selectedId = selectedIds.at(-1) ?? null
  const selected = project.furniture.find((item) => item.id === selectedId)
  const hiddenIds = hiddenFurniture.get(project.id)
  useEffect(() => {
    hiddenIdsRef.current = hiddenIds
  }, [hiddenIds])
  const visibleProject = useMemo(
    () =>
      hiddenIds?.size
        ? {
            ...project,
            furniture: project.furniture.filter(
              (item) => !hiddenIds.has(item.id)
            ),
          }
        : project,
    [project, hiddenIds]
  )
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

  const markLocalProjectStored = useCallback(
    function markLocalProjectStored(queue: ProjectWriteQueue) {
      if (pendingLocalProjectRef.current !== queue) return
      pendingLocalProjectRef.current = null
      if (!isCurrent(queue)) return
      setSaveError(null)
      saveFailureRef.current = null
    },
    [isCurrent]
  )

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
        pendingFinishRef.current !== null ||
        pendingLocalProjectRef.current === queue ||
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
            { ...base, furniture },
            () => !queue.closed
          )
          markLocalProjectStored(queue)
          return saved
        },
        onChange: () => {
          if (queueRef.current === queue) syncSaveState()
        },
      })
      return queue
    },
    [queryClient, syncSaveState, markLocalProjectStored]
  )

  function stillOpen(queue = queueRef.current) {
    return () => Boolean(queue && !queue.closed)
  }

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
        pendingFinishRef.current !== null ||
        pendingLocalProjectRef.current === queue ||
        transientBaseRef.current !== null ||
        !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
      )
    },
    [currentQueue]
  )

  function hasUnsavedLayout() {
    const queue = currentQueue()
    return (
      queue.busy ||
      pendingFinishRef.current !== null ||
      pendingLocalProjectRef.current === queue ||
      transientBaseRef.current !== null ||
      !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
    )
  }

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
   * Reopen a project only after its previous requests finish. Local saves also rewrite the shared workspace index, so they wait for every project.
   */
  const closingFor = useCallback(function closingFor(projectId: string) {
    return isServerMode
      ? closingWritesRef.current.for(projectId)
      : closingWritesRef.current.all()
  }, [])

  const openProject = useCallback(
    function openProject(saved: Project) {
      noticeIdRef.current += 1
      pendingLocalProjectRef.current = null
      queueRef.current = makeQueue(saved, closingFor(saved.id))
      layoutPromiseRef.current = null
      transientBaseRef.current = null
      setDraft(saved)
      setEditorEpoch((epoch) => epoch + 1)
      setSelectedId(null)
      updateGroups([])
      setPast([])
      setFuture([])
      setUploadAttempt(null)
      uploadingRef.current = false
      commandOperationRef.current = null
      setCommandReview(null)
      setBusy(null)
      setBrowserAiStatus("")
      setSaveError(null)
      setConflict(null)
      recoveryOperationRef.current = null
      pendingRoomRef.current = null
      pendingRoomPoses.current = undefined
      setApplyingPlan(false)
      pendingFinishRef.current = null
      structureWriteRef.current = null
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
      setSelectedId,
      updateGroups,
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
      setConflict({
        base: queue.saved,
        // A failed reapply keeps the base the pending finish was made on.
        finishBase:
          conflictRef.current?.finishBase ??
          conflictRef.current?.base.room ??
          queue.saved.room,
        status: "idle",
        error: "",
        open,
      })
      setDirty(true)
      setNotice(
        "저장된 내용이 바뀌어 저장을 멈췄어요. 편집한 내용은 화면에 남아 있어요.",
        "critical"
      )
    },
    [setConflict, setCommandReview, setNotice]
  )

  const reportSaveFailure = useCallback(
    function reportSaveFailure(
      error: unknown,
      resource: "layout" | "finish" = "layout"
    ) {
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
          resource,
        }
      }
      setSaveError(kind)
      const message =
        error instanceof Error ? error.message : "자동으로 저장하지 못했어요."
      setNotice(
        kind === "rejected"
          ? `${message} ${resource === "finish" ? "마감재 변경을 저장하지 못했어요." : "이 배치는 저장되지 않았어요."}`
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
      if (
        conflictRef.current ||
        recoveryOperationRef.current ||
        floorChangeRef.current
      ) {
        setDirty(true)
        return Promise.resolve(queue.saved)
      }
      const promise = queue.saveLayout(furniture)
      if (promise === layoutPromiseRef.current) return promise
      layoutPromiseRef.current = promise
      promise.then(
        () => {
          if (!isCurrent(queue)) return
          if (!pendingFinishRef.current) {
            setSaveError(null)
            saveFailureRef.current = null
          }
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

  const persistLocalProject = useCallback(
    function persistLocalProject(snapshot: Project) {
      if (isServerMode) return
      const queue = currentQueue()
      pendingLocalProjectRef.current = queue
      return queue
        .run("project", async () => {
          const saved = await executeProjectMutation(
            queryClient,
            saveProjectMutationOptions(queryClient, snapshot.id),
            snapshot,
            stillOpen()
          )
          markLocalProjectStored(queue)
          return { project: saved, result: saved }
        })
        .then(() => {
          if (!isCurrent(queue)) return false
          setSaveError(null)
          saveFailureRef.current = null
          syncSaveState()
          return true
        })
        .catch((error: unknown) => {
          if (!isCurrent(queue)) return false
          if (error instanceof WriteCancelledError) return false
          reportSaveFailure(error)
          return false
        })
    },
    [
      currentQueue,
      isCurrent,
      queryClient,
      reportSaveFailure,
      syncSaveState,
      markLocalProjectStored,
    ]
  )

  const loadServerProject = useCallback(
    async function loadServerProject(
      projectId: string,
      onMissing?: () => Promise<void>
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
    if (isConfirmationPending(commandReviewRef.current)) return
    if (floorChangeRef.current) return
    if (
      recoveryOperationRef.current &&
      conflictRef.current?.status === "applying"
    )
      return
    if (transientBaseRef.current) commitPreview()
    const previous = projectRef.current.furniture
    const updated = { ...projectRef.current, furniture: next }
    setPast((history) => [...history.slice(-29), previous])
    setFuture([])
    setDraft(updated)
    void persistLayout(next)
  }

  const selectFurniture = useCallback(
    (id: string | null, extend = false, preserve = false) => {
      const current = selectionRef.current
      if (id && extend) {
        selectFurnitureMany(
          current.includes(id)
            ? current.filter((item) => item !== id)
            : [...current, id]
        )
        return
      }
      if (id && preserve && current.includes(id)) return
      const group =
        id && groupsRef.current.find((members) => members.includes(id))
      if (id && group) {
        const members = group.filter(
          (member) =>
            member !== id &&
            !hiddenIdsRef.current?.has(member) &&
            projectRef.current.furniture.some((item) => item.id === member)
        )
        selectFurnitureMany([...members, id])
      } else setSelectedId(id)
    },
    [selectFurnitureMany, setSelectedId]
  )

  function toggleFurnitureVisibility(id: string) {
    const projectId = projectRef.current.id
    if (hiddenIds?.has(id)) {
      setHiddenFurniture((before) => {
        const ids = new Set(before.get(projectId))
        ids.delete(id)
        return new Map(before).set(projectId, ids)
      })
    } else {
      setHiddenFurniture((before) =>
        new Map(before).set(
          projectId,
          new Set([...(before.get(projectId) ?? []), id])
        )
      )
      selectFurnitureMany(selectionRef.current.filter((item) => item !== id))
    }
  }

  function editSelection(
    action: SelectionAction,
    room?: RoomLabel | null,
    point?: Point2,
    ids = selectionRef.current
  ) {
    if (
      isConfirmationPending(commandReviewRef.current) ||
      floorChangeRef.current ||
      conflictRef.current?.status === "applying"
    )
      return
    const current = projectRef.current
    const targets = current.furniture.filter((item) => ids.includes(item.id))
    if (action === "group" || action === "ungroup") {
      const affected = groupsRef.current.filter((group) =>
        group.some((id) => ids.includes(id))
      )
      const remaining = groupsRef.current.filter(
        (group) => !affected.includes(group)
      )
      const members = [
        ...new Set([...targets.map(({ id }) => id), ...affected.flat()]),
      ]
      if (
        action === "group" &&
        (targets.length < 2 ||
          (affected.length === 1 && affected[0].length === members.length))
      )
        return
      if (action === "ungroup" && !affected.length) return
      const previous = groupsRef.current
      updateGroups(action === "group" ? [...remaining, members] : remaining)
      setPast((history) => [...history.slice(-29), { groups: previous }])
      setFuture([])
      setNotice(
        action === "group"
          ? "가구를 그룹으로 묶었어요."
          : "가구 그룹을 해제했어요."
      )
      return
    }
    if (action === "copy") {
      if (!targets.length) return
      setClipboard(targets.map((item) => ({ ...item })))
      setNotice(`가구 ${targets.length}개를 복사했어요.`)
      return
    }
    if (action === "duplicate" || action === "paste") {
      const source = action === "duplicate" ? targets : clipboard
      if (!source.length) return
      const placed = pasteFurniture(
        current,
        source,
        () => crypto.randomUUID(),
        action === "paste" ? room : undefined,
        action === "paste" ? point : undefined
      )
      if (!placed) {
        setNotice("가구를 놓을 자리가 없어요.", "critical")
        return
      }
      commitFurniture([...current.furniture, ...placed])
      selectFurnitureMany(placed.map(({ id }) => id))
      setNotice(
        `가구 ${placed.length}개를 ${action === "duplicate" ? "복제했어요" : "붙여넣었어요"}.`
      )
      return
    }
    if (
      (action === "rotate" || action === "rotateBack") &&
      targets.length === 1 &&
      targets[0].id === selectedId &&
      !targets[0].locked
    ) {
      updateSelected({
        rotation:
          (targets[0].rotation + (action === "rotate" ? 90 : 270)) % 360,
      })
      return
    }
    const next = editFurniture(current, ids, action, room)
    if (!next) {
      if (targets.length && targets.every((item) => item.locked))
        setNotice("잠긴 가구예요.", "critical")
      else if (action !== "lock" && action !== "unlock")
        setNotice("가구를 배치할 공간을 확인해 주세요.", "critical")
      return
    }
    commitFurniture(next)
    if (action === "lock" || action === "unlock") {
      const changed = targets.filter(
        (item) => Boolean(item.locked) !== (action === "lock")
      )
      setNotice(
        `가구 ${changed.length}개${action === "lock" ? "를 잠갔어요" : "의 잠금을 풀었어요"}.`
      )
    }
    if (action === "delete")
      selectFurnitureMany(
        selectionRef.current.filter((id) => next.some((item) => item.id === id))
      )
  }

  /** Shows a pose as an unsaved preview. `commitPreview` saves it as one edit. */
  const showFurniturePose = useCallback(function showFurniturePose(
    id: string,
    pose: (current: Furniture) => Furniture
  ) {
    if (isConfirmationPending(commandReviewRef.current)) return false
    if (floorChangeRef.current) return false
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
    function moveFurniture(id: string, x: number, z: number, magnetic = true) {
      const ids = selectionRef.current
      if (ids.length < 2 || !ids.includes(id))
        return previewFurniture(id, { x, z }, magnetic)
      if (
        isConfirmationPending(commandReviewRef.current) ||
        floorChangeRef.current ||
        conflictRef.current?.status === "applying"
      )
        return false
      const project = projectRef.current
      const anchor = project.furniture.find((item) => item.id === id)
      if (!anchor || anchor.locked) return false
      const next = translateSelection(project, ids, anchor, x, z)
      if (!next) return false
      transientBaseRef.current ??= project.furniture
      const updated = { ...project, furniture: next }
      projectRef.current = updated
      setProject(updated)
      setDirty(true)
      return true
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
      if (isConfirmationPending(commandReviewRef.current)) return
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

  function updateSelected(update: Partial<Furniture>) {
    if (isConfirmationPending(commandReviewRef.current)) return null
    if (floorChangeRef.current) return null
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

  function duplicateSelected() {
    if (isConfirmationPending(commandReviewRef.current)) return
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
    const room = rooms[roomForFurniture(rooms, source)]
    if (rooms.length > 0 && !room) {
      setNotice("원본 가구를 방 안으로 옮긴 뒤 복사해 주세요.", "critical")
      return
    }
    const copy = findFreePlacement(
      current,
      { ...source, id: crypto.randomUUID() },
      room
    )
    if (!copy) {
      setNotice("이 방에는 가구를 복사할 자리가 없어요.", "critical")
      return
    }
    commitFurniture([...current.furniture, copy])
    setSelectedId(copy.id)
    setNotice(`${withObjectParticle(source.name)} 복사했어요.`)
  }

  function deleteSelected() {
    if (selectionRef.current.length) editSelection("delete")
  }

  /** 카탈로그 ID나 직접 만든 가구(사진으로 잰 가구)를 빈 자리에 놓습니다. */
  function addFurniture(
    source: string | Furniture,
    position?: [number, number],
    focus?: RoomLabel | null,
    variantId?: string
  ) {
    if (isConfirmationPending(commandReviewRef.current)) return false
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
        ? makeFurniture(source, x, z, variantId)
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

  // Commands, uploads and structure saves add history when they finish, so
  // undo waits for them instead of reading an entry they are about to bury.
  function historySettling() {
    return Boolean(
      floorChangeRef.current ||
      transientBaseRef.current ||
      commandOperationRef.current ||
      structureWriteRef.current ||
      (pendingFinishRef.current && currentQueue().busy) ||
      applyingPlan ||
      uploadingRef.current ||
      busy
    )
  }

  function undo() {
    if (isConfirmationPending(commandReviewRef.current)) return
    if (historySettling()) return
    if (conflictRef.current?.status === "applying") return
    const previous = past.at(-1)
    if (!previous) return
    if ("floor" in previous) {
      const current = activeFloorId(projectRef.current)
      void moveToFloor(previous.floor, null).then((moved) => {
        if (!moved) return
        setFuture((history) => [{ floor: current }, ...history])
        setPast((history) =>
          history.at(-1) === previous ? history.slice(0, -1) : history
        )
      })
      return
    }
    if ("groups" in previous) {
      const currentGroups = groupsRef.current
      updateGroups(previous.groups)
      setFuture((history) => [{ groups: currentGroups }, ...history])
      setPast((history) => history.slice(0, -1))
      return
    }
    if (!Array.isArray(previous)) {
      const room = projectRef.current.room
      if (!room || structureWriteRef.current || uploadingRef.current) return
      setFuture((history) => [{ finishes: finishSnapshot(room) }, ...history])
      setPast((history) => history.slice(0, -1))
      commitRoomFinishes(restoreFinishes(room, previous.finishes))
      return
    }
    setFuture((history) => [project.furniture, ...history])
    setPast((history) => history.slice(0, -1))
    setDraft({ ...projectRef.current, furniture: previous })
    void persistLayout(previous)
  }

  function redo() {
    if (isConfirmationPending(commandReviewRef.current)) return
    if (historySettling()) return
    if (conflictRef.current?.status === "applying") return
    const next = future[0]
    if (!next) return
    if ("floor" in next) {
      const current = activeFloorId(projectRef.current)
      void moveToFloor(next.floor, null).then((moved) => {
        if (!moved) return
        setPast((history) => [...history, { floor: current }])
        setFuture((history) =>
          history[0] === next ? history.slice(1) : history
        )
      })
      return
    }
    if ("groups" in next) {
      const currentGroups = groupsRef.current
      updateGroups(next.groups)
      setPast((history) => [...history, { groups: currentGroups }])
      setFuture((history) => history.slice(1))
      return
    }
    if (!Array.isArray(next)) {
      const room = projectRef.current.room
      if (!room || structureWriteRef.current || uploadingRef.current) return
      setPast((history) => [...history, { finishes: finishSnapshot(room) }])
      setFuture((history) => history.slice(1))
      commitRoomFinishes(restoreFinishes(room, next.finishes))
      return
    }
    setPast((history) => [...history, project.furniture])
    setFuture((history) => history.slice(1))
    setDraft({ ...projectRef.current, furniture: next })
    void persistLayout(next)
  }

  function setFinish(index: number | null, surface: Surface, id: string) {
    return setRoomFinish(index, surface, id)
  }

  function setRoomFinish(
    target: number | null,
    kind: Surface,
    finishId: string | null
  ) {
    if (isConfirmationPending(commandReviewRef.current)) return false
    if (floorChangeRef.current) return false
    if (conflictRef.current?.status === "applying") return false
    const room = projectRef.current.room
    if (!room || structureWriteRef.current || uploadingRef.current) return false
    if (finishId !== null && !Object.hasOwn(finishCatalog[kind], finishId))
      return false
    const next = withRoomFinish(room, target, kind, finishId)
    if (next === room) return true
    setPast((history) => [
      ...history.slice(-29),
      { finishes: finishSnapshot(room) },
    ])
    setFuture([])
    commitRoomFinishes(next)
    return true
  }

  function commitRoomFinishes(room: RoomModel) {
    setDraft({ ...projectRef.current, room })
    const queue = currentQueue()
    const saved = queue.saved.room
    if (!queue.busy && saved && sameFinishes(saved, room)) {
      pendingFinishRef.current = null
      if (saveFailureRef.current?.resource === "finish") {
        saveFailureRef.current = null
        setSaveError(null)
      }
      syncSaveState()
      return
    }
    void applyRoom(room, "finish")
  }

  /** The pending finish rebased on the confirmed structure, or null when nothing is left to save. */
  function retryableFinish(queue: ProjectWriteQueue) {
    const finish = pendingFinishRef.current
    const saved = queue.saved.room
    if (!finish || !saved) return finish
    if (sameFinishes(saved, finish)) {
      pendingFinishRef.current = null
      return null
    }
    return saved.rooms.length === finish.rooms.length
      ? restoreFinishes(saved, finishSnapshot(finish))
      : finish
  }

  async function handleSave() {
    if (isConfirmationPending(commandReviewRef.current)) return
    if (
      uploadingRef.current ||
      floorChangeRef.current ||
      structureWriteRef.current
    )
      return
    if (conflictRef.current) {
      setConflict({ ...conflictRef.current, open: true })
      return
    }
    const queue = currentQueue()
    setBusy("save")
    try {
      const finish = retryableFinish(queue)
      if (finish && !(await applyRoom(finish, "finish"))) return
      if (pendingLocalProjectRef.current === queue) {
        if (!(await persistLocalProject(projectRef.current))) return
      } else if (
        !finish ||
        !sameFurniture(projectRef.current.furniture, queue.saved.furniture)
      ) {
        await persistLayout(projectRef.current.furniture)
      }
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

  function restoreSaved(noticeId?: number) {
    if (isConfirmationPending(commandReviewRef.current)) return
    if (floorChangeRef.current || uploadingRef.current) return
    if (noticeId !== undefined && !isActiveSaveFailure(noticeId, "rejected"))
      return
    const queue = currentQueue()
    // Snackbar actions can outlive the failure and bypass the disabled toolbar.
    if (queue.busy || saveError !== "rejected") return
    const saved = queue.saved
    const current = projectRef.current
    transientBaseRef.current = null
    if (saveFailureRef.current?.resource === "finish" && current.room) {
      const currentRoom = current.room
      pendingFinishRef.current = null
      setPast((history) => [
        ...history.slice(-29),
        { finishes: finishSnapshot(currentRoom) },
      ])
      setDraft({ ...current, room: saved.room })
    } else {
      setPast((history) => [...history.slice(-29), current.furniture])
      setDraft({ ...current, furniture: saved.furniture })
      if (!saved.furniture.some((item) => item.id === selectedId))
        setSelectedId(null)
    }
    setFuture([])
    setSaveError(null)
    saveFailureRef.current = null
    syncSaveState()
    setNotice("마지막으로 저장한 상태로 되돌렸어요.")
    const pendingFinish = pendingFinishRef.current
    if (pendingFinish) void applyRoom(pendingFinish, "finish")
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
    if (floorChangeRef.current) return
    if (!text.trim() || busy || commandOperationRef.current) return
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
              { project: saved, proposalId: review!.response.proposalId! },
              stillOpen()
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
                  { project: saved, message: text, focus, furnitureId },
                  stillOpen()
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
                  response.project,
                  stillOpen()
                )
        // Preview/no-op responses have not written anything to local storage.
        if (confirming || result !== saved) markLocalProjectStored(queue)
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
    if (!isServerMode) {
      const floor = activeFloorId(projectRef.current)
      setPast((history) => keepPastLayouts(history, floor))
      setFuture((history) => keepLayoutHistory(history, floor))
    }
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
    if (isConfirmationPending(commandReviewRef.current)) return
    if (floorChangeRef.current || uploadingRef.current) return
    if (conflictRef.current || recoveryOperationRef.current) return
    if (!file) return
    if (pendingFinishRef.current) {
      setNotice(
        "저장하지 못한 마감재 변경이 있어요. 다시 저장하거나 되돌린 뒤 도면을 올려 주세요.",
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
    uploadingRef.current = true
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
          { project: saved, file },
          stillOpen()
        )
        const result = isServerMode
          ? response
          : await executeProjectMutation(
              queryClient,
              saveProjectMutationOptions(queryClient, saved.id),
              response,
              stillOpen()
            )
        markLocalProjectStored(queue)
        if (isServerMode && storedKey(saved) !== storedKey(result))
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
            const latest = projectOnFloor(
              await getProject(saved.id),
              saved.activeFloorId
            )
            if (latest.id !== saved.id)
              throw new Error("다른 프로젝트의 응답이에요.")
            if (
              latest.revision !== undefined &&
              saved.revision !== undefined &&
              latest.revision < saved.revision
            )
              throw new Error("이전 버전의 처리 상태는 적용하지 않았어요.")
            if (storedKey(latest) !== storedKey(saved))
              throw new ApiError("다른 곳에서 배치가 바뀌었어요.", 409, false)
            queryClient.setQueryData(projectKeys.detail(latest.id), latest)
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
      if (isCurrent(queue)) {
        uploadingRef.current = false
        setBusy(null)
      }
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
    rememberActiveProject(saved.id)
    queryClient.setQueryData(projectKeys.detail(saved.id), saved)
    openProject(saved)
    setMessages(initialMessages)
    setProjectLoad({ status: "ready", message: "" })
  }

  async function openManagedProject(id: string) {
    if (!isServerMode || isConfirmationPending(commandReviewRef.current))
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
    const navigation = navigationRef.current
    await closingFor(id)
    const saved = await queryClient.fetchQuery({
      ...projectQueryOptions(id),
      staleTime: 0,
      retry: false,
    })
    if (navigation !== navigationRef.current) return false
    enterManagedProject(saved)
    return saved
  }

  async function renameManagedProject(name: string) {
    if (!isServerMode || isConfirmationPending(commandReviewRef.current))
      return false
    const queue = currentQueue()
    try {
      const updated = await queue.run("rename", async (saved) => {
        const renamed = await renameServerProject(saved, name)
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
    if (!isServerMode || isConfirmationPending(commandReviewRef.current))
      return false
    const queue = currentQueue()
    const copy = await queue.run("copy", async (saved) => {
      if (pendingRoomRef.current)
        throw new Error("편집한 구조를 먼저 적용한 뒤 사본을 만들어 주세요.")
      if (
        transientBaseRef.current ||
        !sameFurniture(projectRef.current.furniture, saved.furniture)
      )
        throw new Error("가구 배치를 저장한 뒤 사본을 만들어 주세요.")
      const copied = await copyServerProject(saved, name)
      return { project: saved, result: copied }
    })
    if (!isCurrent(queue)) return false
    enterManagedProject(copy)
    queryClient.removeQueries({ queryKey: projectKeys.list, exact: true })
    return copy
  }

  async function handleCreate(name: string) {
    if (isConfirmationPending(commandReviewRef.current)) return false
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
      const created = await createProjectMutation.mutateAsync(trimmedName)
      // The user opened another project while this one was being created.
      if (navigationRef.current !== navigation) return false
      navigationRef.current += 1
      if (isServerMode) {
        activeProjectIdRef.current = created.id
        rememberActiveProject(created.id)
        setProjectLoad({ status: "ready", message: "" })
      }
      void closeQueue()
      openProject(created)
      void persistLocalProject(created)
      setMessages(initialMessages)
      setLeftTab("furniture")
      setNotice("새 프로젝트를 만들었어요. 먼저 집 구조를 잡아 주세요.")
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

  function openSampleProject() {
    if (isConfirmationPending(commandReviewRef.current)) return
    if (!confirmLeave()) return
    if (isServerMode) {
      void loadServerProject(sampleProject.id)
      return
    }
    navigationRef.current += 1
    void closeQueue()
    const sample = structuredClone(sampleProject)
    openProject(sample)
    void persistLocalProject(sample)
    setNotice("예제 집을 열었어요.")
  }

  async function applyRoom(
    room: RoomModel,
    kind: "structure" | "finish" = "structure",
    poses?: readonly PlanPoseTransform[]
  ) {
    if (isConfirmationPending(commandReviewRef.current)) return false
    if (floorChangeRef.current) return false
    const finishing = kind === "finish"
    const furniture =
      !finishing && poses?.length
        ? applyPlanPoses(projectRef.current.furniture, poses)
        : undefined
    if (!finishing && conflictRef.current?.status !== "applying")
      pendingRoomPoses.current = poses
    const pending = finishing ? pendingFinishRef : pendingRoomRef
    if (conflictRef.current || recoveryOperationRef.current) {
      if (conflictRef.current?.status !== "applying") pending.current = room
      if (conflictRef.current && !finishing)
        setConflict({ ...conflictRef.current, open: true })
      syncSaveState()
      return false
    }
    pending.current = room
    if (!finishing) {
      structureWriteRef.current = room
      setNotice("")
    }
    const queue = currentQueue()
    if (furniture) setApplyingPlan(true)
    try {
      await queue.run("room", async (saved) => {
        const updated = await executeProjectMutation(
          queryClient,
          saveRoomMutationOptions(queryClient, saved.id),
          { project: saved, room, furniture },
          stillOpen()
        )
        markLocalProjectStored(queue)
        if (
          isCurrent(queue) &&
          (!finishing || projectRef.current.room === room)
        ) {
          setDraft({
            ...projectRef.current,
            room: finishing ? room : updated.room,
            ...(furniture ? { furniture: updated.furniture } : {}),
            updatedAt: updated.updatedAt,
          })
        }
        return { project: updated, result: updated }
      })
      if (!isCurrent(queue)) return false
      if (pending.current === room) {
        pending.current = null
        if (!finishing) pendingRoomPoses.current = undefined
      }
      if (!finishing) {
        pendingFinishRef.current = null
        // Room order can change after structural edits. Furniture history is independent.
        const floor = activeFloorId(projectRef.current)
        const transform =
          furniture && poses
            ? (layout: Furniture[]) => applyPlanPoses(layout, poses)
            : undefined
        setPast((history) => keepPastLayouts(history, floor, transform))
        setFuture((history) => keepLayoutHistory(history, floor, transform))
      }
      if (
        !pendingFinishRef.current &&
        sameFurniture(projectRef.current.furniture, queue.saved.furniture)
      ) {
        setSaveError(null)
        saveFailureRef.current = null
      }
      syncSaveState()
      if (!finishing) setNotice("구조를 저장했어요.", "positive")
      else if (
        !queue.busy &&
        Date.now() - lastNoticeAtRef.current > autosaveNoticeQuietMs
      )
        setNotice("자동으로 저장했어요.", "positive")
      return true
    } catch (error) {
      if (!isCurrent(queue) || error instanceof WriteCancelledError)
        return false
      if (finishing) {
        reportSaveFailure(error, "finish")
      } else if (saveFailureKind(error) === "conflict") {
        reportConflict(error)
      } else {
        setNotice(
          error instanceof Error
            ? error.message
            : "구조를 저장하지 못했어요. 다시 시도해 주세요.",
          "critical"
        )
      }
      return false
    } finally {
      if (furniture && isCurrent(queue)) setApplyingPlan(false)
      if (structureWriteRef.current === room) structureWriteRef.current = null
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
    function rememberRoomDraft(
      room: RoomModel | null,
      poses?: readonly PlanPoseTransform[]
    ) {
      if (isConfirmationPending(commandReviewRef.current)) return
      if (conflictRef.current?.status === "applying") return
      pendingRoomRef.current = room
      pendingRoomPoses.current = room ? poses : undefined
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
      const stored = isServerMode
        ? await getProject(queue.projectId)
        : readLocalProject(queue.projectId).project
      if (!stored) throw new Error("프로젝트를 찾을 수 없어요.")
      if (!isCurrent(queue) || recoveryOperationRef.current !== operation)
        return
      const floor = activeFloorId(projectRef.current)
      const floorMissing = !floorList(stored).some(
        (entry) => entry.id === floor
      )
      const latest = projectOnFloor(stored, floor)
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
          ? "편집 중인 층이 최신 내용에 없어요. 최신 내용을 사용한 뒤 층을 다시 만들어 주세요."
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
        "화면의 미저장 변경을 버리고 확인한 최신 내용으로 바꿀까요?"
      )
    )
      return
    void closeQueue()
    queryClient.setQueryData<Project>(
      projectKeys.detail(latest.id),
      (cached) =>
        cached && (cached.revision ?? -1) > (latest.revision ?? -1)
          ? cached
          : latest
    )
    openProject(latest)
    setNotice("확인한 최신 내용을 불러왔어요.")
  }

  async function reapplyConflictDraft() {
    if (floorChangeRef.current) return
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
    const draft = pendingRoomRef.current
    const finish = pendingFinishRef.current
    const latestRoom = current.latest.room
    const baseRoom = current.finishBase ?? current.base.room
    // Rooms have no stable identity, so a structure draft is only reapplied
    // over the exact room it was drawn on, and finishes are matched by order
    // and outline. Anything ambiguous stops before writing.
    const floorId = activeFloorId(projectRef.current)
    const height = (project: Project) =>
      floorList(project).find((floor) => floor.id === floorId)?.height
    const serverKeptRoom =
      JSON.stringify(baseRoom ?? null) === JSON.stringify(latestRoom ?? null) &&
      height(current.base) === height(current.latest)
    const keepDraft = Boolean(draft && !finish && serverKeptRoom)
    const merged =
      !finish || !latestRoom || !baseRoom || (draft && !serverKeptRoom)
        ? null
        : mergeFinishes(baseRoom, finish, latestRoom, draft ?? latestRoom)
    if ((draft || finish) && !keepDraft && !merged) {
      setConflict({
        ...current,
        error:
          "다른 곳에서 방 구성이나 마감재가 바뀌어 내 변경을 그대로 옮길 수 없어요. 최신 내용을 사용한 뒤 다시 편집해 주세요.",
      })
      return
    }
    const room = keepDraft ? draft : merged
    const poses = pendingRoomPoses.current
    const transformed = poses?.length
      ? applyPlanPoses(furniture, poses)
      : undefined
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
            { project: saved, room, furniture: transformed },
            stillOpen()
          )
          if (isCurrent(queue)) {
            pendingRoomRef.current = null
            pendingRoomPoses.current = undefined
            pendingFinishRef.current = null
            setDraft({
              ...projectRef.current,
              room: updated.room,
              ...(transformed ? { furniture: updated.furniture } : {}),
            })
          }
          return { project: updated, result: updated }
        })
      }
      if (!room || !transformed) await queue.saveLayout(furniture)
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
      setNotice("내 변경을 최신 내용에 적용했어요.", "positive")
    } catch (error) {
      if (!isCurrent(queue) || recoveryOperationRef.current !== operation)
        return
      // A room write may already have succeeded. Keep that confirmed base and the remaining furniture intent.
      queue.suspend(new ApiError("복구 결과를 다시 확인해 주세요.", 409, false))
      setSaveError("conflict")
      setConflict({
        base: queue.saved,
        // Until the finish is written, merge it against the room it was chosen on.
        ...(pendingFinishRef.current
          ? { finishBase: current.finishBase ?? current.base.room }
          : {}),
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

  function floorChangeBlocker() {
    if (conflictRef.current || recoveryOperationRef.current)
      return "저장 충돌을 먼저 해결해 주세요."
    if (
      isConfirmationPending(commandReviewRef.current) ||
      commandOperationRef.current
    )
      return "진행 중인 AI 요청을 마친 뒤 층을 바꿔 주세요."
    if (structureWriteRef.current || pendingFinishRef.current || applyingPlan)
      return "구조 저장이 끝난 뒤 층을 바꿔 주세요."
    if (uploadingRef.current) return "도면 업로드가 끝난 뒤 층을 바꿔 주세요."
    if (hasUnsavedLayout())
      return "저장하지 못한 변경이 있어요. 다시 저장하거나 되돌린 뒤 층을 바꿔 주세요."
    return null
  }

  /**
   * Runs one floor operation at a time. Editing stays locked from before the
   * wait for pending saves until the floor write settles, so nothing made in
   * between can land on the wrong floor. `acceptedDraft` is the structure draft
   * the user already agreed to drop; any other draft is confirmed after the wait.
   */
  async function withFloorLock<T>(
    acceptedDraft: RoomModel | null,
    run: (queue: ProjectWriteQueue) => Promise<T | false>
  ) {
    if (floorChangeRef.current) return false
    if (transientBaseRef.current) commitPreview()
    floorChangeRef.current = true
    setFloorChanging(true)
    try {
      const queue = currentQueue()
      await queue.whenIdle()
      if (!isCurrent(queue)) return false
      const blocker = floorChangeBlocker()
      if (blocker) {
        setNotice(blocker, "critical")
        return false
      }
      if (
        pendingRoomRef.current &&
        pendingRoomRef.current !== acceptedDraft &&
        !window.confirm(
          "저장하지 않은 구조 변경이 있어요. 층을 바꾸면 이 변경은 사라져요. 계속할까요?"
        )
      )
        return false
      return await run(queue)
    } finally {
      floorChangeRef.current = false
      setFloorChanging(false)
    }
  }

  function moveToFloor(floorId: string, acceptedDraft: RoomModel | null) {
    return withFloorLock(acceptedDraft, async (queue) => {
      if (floorId === activeFloorId(projectRef.current)) return false
      pendingRoomRef.current = null
      pendingRoomPoses.current = undefined
      queue.reproject((saved) => switchFloor(saved, floorId))
      setDraft(switchFloor(projectRef.current, floorId))
      setSelectedId(null)
      syncSaveState()
      return true
    })
  }

  async function selectFloor(floorId: string) {
    const previous = activeFloorId(projectRef.current)
    if (floorId === previous) return true
    if (!(await moveToFloor(floorId, pendingRoomRef.current))) return false
    setPast((history) => [...history.slice(-29), { floor: previous }])
    setFuture([])
    return true
  }

  function changeFloors(
    change: (project: Project) => Project,
    options: { clearHistory?: boolean; done: string }
  ) {
    try {
      change(projectRef.current)
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : String(error),
        "critical"
      )
      return Promise.resolve(false)
    }
    return withFloorLock(pendingRoomRef.current, async (queue) => {
      const previous = activeFloorId(projectRef.current)
      let next: Project
      try {
        next = change(projectRef.current)
      } catch (error) {
        setNotice(
          error instanceof Error ? error.message : String(error),
          "critical"
        )
        return false
      }
      const selected = activeFloorId(next)
      try {
        await queue.run("floors", async (saved) => {
          const updated = await executeProjectMutation(
            queryClient,
            saveFloorsMutationOptions(queryClient, saved.id),
            { ...next, revision: saved.revision },
            stillOpen(queue)
          )
          return { project: updated, result: updated }
        })
      } catch (error) {
        if (!isCurrent(queue) || error instanceof WriteCancelledError)
          return false
        reportFloorFailure(error)
        return false
      }
      if (!isCurrent(queue)) return false
      // The editor shows the new floors only once they are saved, and a
      // dropped structure draft restarts the structure editor.
      if (pendingRoomRef.current) setEditorEpoch((epoch) => epoch + 1)
      pendingRoomRef.current = null
      pendingRoomPoses.current = undefined
      setDraft(next)
      if (selected !== previous) setSelectedId(null)
      syncSaveState()
      if (options.clearHistory) {
        setPast([])
        setFuture([])
      } else if (selected !== previous) {
        setPast((history) => [...history.slice(-29), { floor: previous }])
        setFuture([])
      }
      setNotice(options.done, "positive")
      return true
    })
  }

  function reportFloorFailure(error: unknown) {
    if (saveFailureKind(error) === "conflict") {
      reportConflict(error)
      return
    }
    setNotice(
      `${error instanceof Error ? error.message : "저장하지 못했어요."} 층은 바뀌지 않았어요. 다시 시도해 주세요.`,
      "critical"
    )
  }

  return {
    project,
    floors: floorList(project),
    activeFloorId: activeFloorId(project),
    ghostFloors,
    setGhostFloors,
    selectFloor,
    addFloor: (options: { copyOutline: boolean; name?: string }) => {
      let added = ""
      return changeFloors(
        (current) => {
          const result = withAddedFloor(current, options)
          added ||= result.floorId
          return switchFloor(
            withAddedFloor(current, { ...options, id: added }).project,
            added
          )
        },
        { done: "층을 추가했어요." }
      )
    },
    renameFloor: (id: string, name: string) =>
      changeFloors((current) => withRenamedFloor(current, id, name), {
        done: "층 이름을 바꿨어요.",
      }),
    moveFloor: (id: string, delta: -1 | 1) =>
      changeFloors((current) => withMovedFloor(current, id, delta), {
        done: "층 순서를 바꿨어요.",
      }),
    setFloorHeight: (id: string, height: number) =>
      changeFloors((current) => withFloorHeight(current, id, height), {
        done: "층 높이를 바꿨어요.",
      }),
    deleteFloor: (id: string) =>
      changeFloors((current) => withoutFloor(current, id), {
        clearHistory: true,
        done: "층을 지웠어요.",
      }),
    editorEpoch,
    roomBounds,
    applyRoom,
    setRoomFinish,
    rememberRoomDraft,
    projectLoad,
    selected,
    selectedId,
    selectedIds,
    selectFurnitureMany,
    visibleProject,
    toggleFurnitureVisibility,
    editSelection,
    canPaste: clipboard.length > 0,
    canUngroup: groups.some((group) =>
      group.some((id) => selectedIds.includes(id))
    ),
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
    confirmLeave,
    exportProject,
    saveProject: () => void handleSave(),
    retryFailedSave,
    restoreSavedProject: restoreSaved,
    setLeftTab,
    setCategory,
    setFinish,
    addFurniture,
    dropFurniture,
    duplicateSelected,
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
    updateSelected,
    moveSelectedToRoom,
    deleteSelected,
    dismissNotice,
    uploadFloorPlan: (file?: File) => void handleUpload(file),
    createProject: handleCreate,
    openManagedProject,
    renameManagedProject,
    copyManagedProject,
  }
}
