import { ApiError } from "@/lib/http-client"

import type { Furniture, Project } from "./types"

export class WriteCancelledError extends Error {
  constructor() {
    super("프로젝트를 바꿔서 저장하지 않은 요청을 취소했어요.")
    this.name = "WriteCancelledError"
  }
}

export class WriteSkippedError extends Error {
  constructor(cause: unknown) {
    super("앞선 저장이 실패해서 이 변경을 저장하지 못했어요.", { cause })
    this.name = "WriteSkippedError"
  }
}

export function saveFailureKind(
  error: unknown
): "conflict" | "rejected" | "network" {
  if (error instanceof ApiError && error.status === 409) return "conflict"
  return error instanceof ApiError &&
    !error.retryable &&
    error.status !== null &&
    error.status >= 400 &&
    error.status < 500
    ? "rejected"
    : "network"
}

type Task = {
  kind: string
  layout?: Furniture[]
  run: (saved: Project) => Promise<{ project: Project; result: unknown }>
  resolve: (value: unknown) => void
  reject: (error: unknown) => void
  promise: Promise<unknown>
}

type Options = {
  /** Start writing after the previous project's request finishes. */
  after?: Promise<unknown>
  saveLayout: (saved: Project, furniture: Furniture[]) => Promise<Project>
  onChange?: () => void
}

/**
 * Sends layout, room, and command writes for one project in request order.
 * The server reads and rewrites the whole project, so overlapping requests can overwrite earlier changes.
 * `saved` is the last server-confirmed snapshot, separate from the on-screen draft.
 */
export class ProjectWriteQueue {
  readonly projectId: string
  private savedProject: Project
  private readonly pending: Task[] = []
  private readonly interruptedUnlocks = new Set<string>()
  private running: Task | null = null
  private isClosed = false
  private conflict: unknown = null
  private idle: Promise<void> = Promise.resolve()
  private readonly options: Options

  constructor(saved: Project, options: Options) {
    this.projectId = saved.id
    this.savedProject = saved
    this.options = options
    if (options.after) this.idle = options.after.then(noop, noop)
  }

  get saved() {
    return this.savedProject
  }

  get closed() {
    return this.isClosed
  }

  get busy() {
    return this.running !== null || this.pending.length > 0
  }

  whenIdle() {
    return this.idle
  }

  selectFloor(project: Project) {
    if (
      this.busy ||
      this.closed ||
      this.conflict ||
      project.id !== this.projectId
    )
      throw new Error("저장이 끝난 뒤 층을 바꿔 주세요.")
    this.savedProject = project
    this.interruptedUnlocks.clear()
  }

  /** Explicit recovery only: never call this just because a background GET completed. */
  resumeWith(project: Project) {
    if (this.closed || this.busy || project.id !== this.projectId)
      throw new Error("현재 프로젝트의 저장이 끝난 뒤 다시 확인해 주세요.")
    this.savedProject = project
    this.interruptedUnlocks.clear()
    this.conflict = null
    this.options.onChange?.()
  }

  suspend(error: unknown) {
    this.conflict = error
    this.rejectPending(new WriteSkippedError(error))
  }

  saveLayout(furniture: Furniture[]): Promise<Project> {
    // A network failure may leave an edited draft beyond its unconfirmed unlock.
    // Restore that explicit step at the last confirmed pose on the user's retry.
    if (!this.busy && this.interruptedUnlocks.size) {
      const targets = new Map(furniture.map((item) => [item.id, item]))
      const retry = new Set(
        this.saved.furniture
          .filter((item) => {
            const next = targets.get(item.id)
            return (
              item.locked &&
              this.interruptedUnlocks.has(item.id) &&
              (!next ||
                next.x !== item.x ||
                next.z !== item.z ||
                next.rotation !== item.rotation)
            )
          })
          .map((item) => item.id)
      )
      if (retry.size)
        void this.queueLayout(
          this.saved.furniture.map((item) =>
            retry.has(item.id) ? { ...item, locked: false } : item
          ),
          retry
        )
    }
    const prior =
      this.pending.findLast((task) => task.layout)?.layout ??
      this.running?.layout ??
      this.saved.furniture
    const locked = new Set(
      prior.filter((item) => item.locked).map((item) => item.id)
    )
    const unlocks = new Set(
      furniture
        .filter((item) => item.locked === false && locked.has(item.id))
        .map((item) => item.id)
    )
    return this.queueLayout(furniture, unlocks)
  }

  private queueLayout(
    furniture: Furniture[],
    unlocks: Set<string>
  ): Promise<Project> {
    const tail = this.pending.at(-1)
    // Never replace an explicit unlock with a later movement or deletion.
    if (!unlocks.size && tail?.kind === "layout" && tail.layout) {
      tail.layout = furniture
      return tail.promise as Promise<Project>
    }
    const task = this.createTask(
      unlocks.size ? "unlock" : "layout",
      async (saved) => {
        const project = await this.options.saveLayout(saved, task.layout!)
        return { project, result: project }
      }
    )
    task.layout = furniture
    const result = this.push(task) as Promise<Project>
    if (unlocks.size)
      void result.then(
        () => {
          for (const id of unlocks) this.interruptedUnlocks.delete(id)
        },
        (error: unknown) => {
          if (
            !this.closed &&
            !this.conflict &&
            saveFailureKind(error) === "network"
          )
            for (const id of unlocks) this.interruptedUnlocks.add(id)
        }
      )
    return result
  }

  run<R>(
    kind: string,
    run: (saved: Project) => Promise<{ project: Project; result: R }>
  ): Promise<R> {
    return this.push(this.createTask(kind, run)) as Promise<R>
  }

  rebasePendingLayouts(rebase: (furniture: Furniture[]) => Furniture[]) {
    for (const task of this.pending) {
      if (task.layout) task.layout = rebase(task.layout)
    }
  }

  /** Cancel queued writes and return a promise for the in-flight request. */
  close(): Promise<void> {
    this.isClosed = true
    this.rejectPending(new WriteCancelledError())
    this.options.onChange?.()
    return this.idle
  }

  private createTask(kind: string, run: Task["run"]): Task {
    let resolve!: Task["resolve"]
    let reject!: Task["reject"]
    const promise = new Promise<unknown>((res, rej) => {
      resolve = res
      reject = rej
    })
    // Avoid an unhandled rejection when callers intentionally ignore a task.
    promise.catch(noop)
    return { kind, run, resolve, reject, promise }
  }

  private push(task: Task) {
    if (this.isClosed) {
      task.reject(new WriteCancelledError())
      return task.promise
    }
    if (this.conflict) {
      task.reject(this.conflict)
      return task.promise
    }
    this.pending.push(task)
    if (!this.running && this.pending.length === 1) {
      this.idle = this.idle.then(() => this.drain())
    }
    this.options.onChange?.()
    return task.promise
  }

  private async drain() {
    while (this.pending.length && !this.isClosed) {
      const task = this.pending.shift()!
      this.running = task
      this.options.onChange?.()
      try {
        const { project, result } = await task.run(this.savedProject)
        if (
          project.id !== this.projectId ||
          (this.savedProject.revision !== undefined &&
            (project.revision === undefined ||
              project.revision < this.savedProject.revision))
        )
          throw new ApiError(
            "프로젝트 버전이 이전으로 돌아가 응답을 적용하지 않았어요.",
            409,
            false
          )
        this.savedProject = project
        this.running = null
        task.resolve(result)
      } catch (error) {
        this.running = null
        if (saveFailureKind(error) === "conflict") this.conflict = error
        // Later writes would use a stale snapshot, so reject them without sending.
        this.rejectPending(new WriteSkippedError(error))
        task.reject(error)
      }
      this.options.onChange?.()
    }
  }

  private rejectPending(error: unknown) {
    for (const task of this.pending.splice(0)) task.reject(error)
  }
}

/**
 * Remembers the in-flight writes of closed queues for every project.
 */
export class ClosingWrites {
  private readonly byProject = new Map<string, Promise<void>>()

  add(queue: ProjectWriteQueue): Promise<void> {
    const projectId = queue.projectId
    const closing = Promise.all([
      this.byProject.get(projectId),
      queue.close(),
    ]).then(noop)
    this.byProject.set(projectId, closing)
    void closing.then(() => {
      if (this.byProject.get(projectId) === closing)
        this.byProject.delete(projectId)
    })
    return closing
  }

  for(projectId: string): Promise<void> | undefined {
    return this.byProject.get(projectId)
  }

  all(): Promise<void> {
    return Promise.all(this.byProject.values()).then(noop)
  }
}

function sameItem(a: Furniture | undefined, b: Furniture | undefined) {
  if (a === b) return true
  if (!a || !b) return false
  return (
    a.id === b.id &&
    a.catalogId === b.catalogId &&
    a.name === b.name &&
    a.category === b.category &&
    a.x === b.x &&
    a.z === b.z &&
    a.rotation === b.rotation &&
    a.color === b.color &&
    Boolean(a.locked) === Boolean(b.locked) &&
    a.variantId === b.variantId
  )
}

export function sameFurniture(a: Furniture[], b: Furniture[]) {
  return (
    a === b ||
    (a.length === b.length && a.every((item, i) => sameItem(item, b[i])))
  )
}

/**
 * Applies the user's furniture changes (`mine`) made after a command (`base`) over the server result (`theirs`).
 * User changes win for touched furniture; all other furniture follows the server result.
 */
export function mergeFurniture(
  base: Furniture[],
  theirs: Furniture[],
  mine: Furniture[]
) {
  if (sameFurniture(base, mine)) return theirs
  const baseById = new Map(base.map((item) => [item.id, item]))
  const mineById = new Map(mine.map((item) => [item.id, item]))
  const changed = (id: string) => !sameItem(baseById.get(id), mineById.get(id))

  const merged: Furniture[] = []
  for (const item of theirs) {
    if (!changed(item.id)) merged.push(item)
    else if (mineById.has(item.id)) merged.push(mineById.get(item.id)!)
  }
  const mergedIds = new Set(merged.map((item) => item.id))
  for (const item of mine) {
    if (!mergedIds.has(item.id) && changed(item.id)) merged.push(item)
  }
  return merged
}

function noop() {}
