import type {
  CameraPose,
  RenderKind,
  RenderSettings,
  Resolution,
  ShotQuality,
  ViewKind,
} from "./render-math"

export type RenderRecord = {
  id: string
  projectId: string
  projectName: string
  createdAt: string
  width: number
  height: number
  kind: RenderKind
  viewLabel: string
  cameraLabel?: string
  timeOfDay?: string
  quality?: ShotQuality
  resolution: Resolution
  settings: RenderSettings
  sizeBytes: number
}

export type SavedView = {
  id: string
  projectId: string
  name: string
  pose: CameraPose
  camera?: { view: ViewKind; currentCamera: boolean }
  createdAt: string
}

type StoreValues = {
  renders: RenderRecord
  images: { png: Blob; thumbnail: Blob }
  views: SavedView
  covers: string
  previews: Blob
}
export type StoreName = keyof StoreValues
const storeNames = [
  "renders",
  "images",
  "views",
  "covers",
  "previews",
] as const satisfies readonly StoreName[]

export type RenderStoreAdapter = {
  get: <S extends StoreName>(
    store: S,
    key: string
  ) => Promise<StoreValues[S] | undefined>
  getAll: <S extends StoreName>(
    store: S,
    projectId?: string
  ) => Promise<StoreValues[S][]>
  put: <S extends StoreName>(
    store: S,
    key: string,
    value: StoreValues[S]
  ) => Promise<void>
  delete: (store: StoreName, key: string) => Promise<void>
  transaction?: <T>(
    work: (adapter: RenderStoreAdapter) => Promise<T>,
    signal?: AbortSignal
  ) => Promise<T>
}

export function createMemoryAdapter(): RenderStoreAdapter {
  const stores: { [S in StoreName]: Map<string, StoreValues[S]> } = {
    renders: new Map(),
    images: new Map(),
    views: new Map(),
    covers: new Map(),
    previews: new Map(),
  }
  return {
    get: async (store, key) => stores[store].get(key),
    getAll: async (store, projectId) =>
      [...stores[store].values()].filter(
        (entry) =>
          !projectId ||
          (typeof entry === "object" &&
            "projectId" in entry &&
            entry.projectId === projectId)
      ),
    put: async (store, key, value) => {
      stores[store].set(key, value)
    },
    delete: async (store, key) => {
      stores[store].delete(key)
    },
  }
}

export const renderDatabaseName = "kokoro-renders"

function promisify<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

export function createIndexedDbAdapter(
  factory?: IDBFactory
): RenderStoreAdapter {
  let opening: Promise<IDBDatabase> | null = null

  async function open() {
    opening ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = (factory ?? indexedDB).open(renderDatabaseName, 2)
      request.onupgradeneeded = () => {
        for (const name of storeNames) {
          const objects = request.result.objectStoreNames.contains(name)
            ? request.transaction?.objectStore(name)
            : request.result.createObjectStore(name)
          if (
            (name === "renders" || name === "views") &&
            !objects?.indexNames.contains("projectId")
          ) {
            objects?.createIndex("projectId", "projectId")
          }
        }
      }
      request.onsuccess = () => {
        request.result.onversionchange = () => {
          request.result.close()
          opening = null
        }
        resolve(request.result)
      }
      request.onerror = () => reject(request.error)
    })
    try {
      return await opening
    } catch (error) {
      opening = null
      throw error
    }
  }

  const getAll = (objects: IDBObjectStore, projectId?: string) =>
    projectId && objects.indexNames.contains("projectId")
      ? objects.index("projectId").getAll(projectId)
      : objects.getAll()

  async function run<T>(
    names: StoreName | readonly StoreName[],
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => Promise<T>,
    signal?: AbortSignal
  ) {
    signal?.throwIfAborted()
    const database = await open()
    signal?.throwIfAborted()
    const transaction = database.transaction(
      typeof names === "string" ? names : [...names],
      mode
    )
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onabort = () =>
        reject(
          signal?.reason ??
            transaction.error ??
            new Error("IndexedDB transaction aborted")
        )
    })
    const abort = () => {
      try {
        transaction.abort()
      } catch {
        // A completed transaction can no longer be cancelled.
      }
    }
    signal?.addEventListener("abort", abort, { once: true })
    try {
      const [result] = await Promise.all([work(transaction), done])
      return result
    } catch (error) {
      abort()
      await done.catch(() => {})
      throw error
    } finally {
      signal?.removeEventListener("abort", abort)
    }
  }

  const inTransaction = (tx: IDBTransaction): RenderStoreAdapter => ({
    get: (store, key) => promisify(tx.objectStore(store).get(key)),
    getAll: (store, projectId) =>
      promisify(getAll(tx.objectStore(store), projectId)),
    put: async (store, key, value) => {
      await promisify(tx.objectStore(store).put(value, key))
    },
    delete: async (store, key) => {
      await promisify(tx.objectStore(store).delete(key))
    },
  })

  return {
    get: (store, key) =>
      run(store, "readonly", (tx) => inTransaction(tx).get(store, key)),
    getAll: (store, projectId) =>
      run(store, "readonly", (tx) =>
        inTransaction(tx).getAll(store, projectId)
      ),
    put: (store, key, value) =>
      run(store, "readwrite", (tx) => inTransaction(tx).put(store, key, value)),
    delete: (store, key) =>
      run(store, "readwrite", (tx) => inTransaction(tx).delete(store, key)),
    transaction: (work, signal) =>
      run(storeNames, "readwrite", (tx) => work(inTransaction(tx)), signal),
  }
}

export type RenderFilter = {
  projectId?: string | null
  kind?: RenderKind | null
  quality?: Resolution | null
}

export type NewRender = Omit<RenderRecord, "id" | "createdAt" | "sizeBytes"> & {
  id?: string
  createdAt?: string
  png: Blob
  thumbnail: Blob
}

const writeError =
  "렌더샷을 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."
const readError =
  "렌더샷을 불러오지 못했어요. 브라우저의 사이트 데이터 권한을 확인해 주세요."

async function guard<T>(work: () => Promise<T>, message: string) {
  try {
    return await work()
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError")
      throw error
    throw new Error(message, { cause: error })
  }
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function createRenderStore(adapter: RenderStoreAdapter) {
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach((listener) => listener())

  async function write<T>(
    work: (target: RenderStoreAdapter) => Promise<T>,
    signal?: AbortSignal
  ) {
    signal?.throwIfAborted()
    const result = await (adapter.transaction
      ? adapter.transaction(work, signal)
      : work(adapter))
    notify()
    return result
  }

  async function removeRender(adapter: RenderStoreAdapter, id: string) {
    const record = await adapter.get("renders", id)
    await adapter.delete("renders", id)
    await adapter.delete("images", id)
    if (record && (await adapter.get("covers", record.projectId)) === id) {
      await adapter.delete("covers", record.projectId)
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    listRenders: (filter: RenderFilter = {}) =>
      guard(async () => {
        const records = await adapter.getAll(
          "renders",
          filter.projectId ?? undefined
        )
        return records
          .filter(
            (record) =>
              (!filter.projectId || record.projectId === filter.projectId) &&
              (!filter.kind || record.kind === filter.kind) &&
              (!filter.quality || record.resolution === filter.quality)
          )
          .toSorted((left, right) =>
            right.createdAt.localeCompare(left.createdAt)
          )
      }, readError),

    saveRender: (
      {
        png,
        thumbnail,
        id = newId(),
        createdAt = new Date().toISOString(),
        ...meta
      }: NewRender,
      signal?: AbortSignal
    ) =>
      guard(
        () =>
          write(async (target) => {
            const record: RenderRecord = {
              ...meta,
              id,
              createdAt,
              sizeBytes: png.size,
            }
            await target.put("images", id, { png, thumbnail })
            await target.put("renders", id, record)
            return record
          }, signal),
        writeError
      ),

    deleteRender: (id: string) =>
      guard(
        () => write((target) => removeRender(target, id)),
        "렌더샷을 지우지 못했어요. 잠시 후 다시 시도해 주세요."
      ),

    deleteRendersForProject: (projectId: string) =>
      guard(
        () =>
          write(async (target) => {
            const records = await target.getAll("renders", projectId)
            for (const record of records) {
              if (record.projectId !== projectId) continue
              await target.delete("renders", record.id)
              await target.delete("images", record.id)
            }
            await target.delete("covers", projectId)
            for (const view of await target.getAll("views", projectId)) {
              if (view.projectId === projectId)
                await target.delete("views", view.id)
            }
          }),
        "프로젝트의 렌더샷을 지우지 못했어요."
      ),

    getRenderBlob: (id: string) =>
      guard(
        async () => (await adapter.get("images", id))?.png ?? null,
        readError
      ),

    getRenderThumbnail: (id: string) =>
      guard(
        async () => (await adapter.get("images", id))?.thumbnail ?? null,
        readError
      ),

    getCover: (projectId: string) =>
      guard(
        async () => (await adapter.get("covers", projectId)) ?? null,
        readError
      ),

    setCover: (projectId: string, renderId: string) =>
      guard(
        () =>
          write(async (target) => {
            const record = await target.get("renders", renderId)
            if (!record || record.projectId !== projectId) {
              throw new Error(
                "이 프로젝트의 렌더샷만 대표 이미지로 정할 수 있어요."
              )
            }
            await target.put("covers", projectId, renderId)
          }),
        "대표 이미지를 설정하지 못했어요. 프로젝트의 렌더샷을 다시 골라 주세요."
      ),

    clearCover: (projectId: string) =>
      guard(async () => {
        await adapter.delete("covers", projectId)
        notify()
      }, writeError),

    listSavedViews: (projectId: string) =>
      guard(async () => {
        const views = await adapter.getAll("views", projectId)
        return views
          .filter((view) => view.projectId === projectId)
          .toSorted((left, right) =>
            left.createdAt.localeCompare(right.createdAt)
          )
      }, readError),

    saveView: (
      projectId: string,
      name: string,
      pose: CameraPose,
      camera?: SavedView["camera"]
    ) =>
      guard(async () => {
        const view: SavedView = {
          id: newId(),
          projectId,
          name,
          pose,
          ...(camera && { camera }),
          createdAt: new Date().toISOString(),
        }
        await adapter.put("views", view.id, view)
        return view
      }, "뷰를 저장하지 못했어요. 브라우저 저장 공간을 확인해 주세요."),

    renameView: (id: string, name: string) =>
      guard(
        () =>
          write(async (target) => {
            const view = await target.get("views", id)
            if (!view || !name.trim())
              throw new Error("저장 뷰 이름을 확인해 주세요.")
            const next = { ...view, name: name.trim() }
            await target.put("views", id, next)
            return next
          }),
        "뷰 이름을 바꾸지 못했어요. 이름을 확인해 주세요."
      ),

    deleteView: (id: string) =>
      guard(
        () => write((target) => target.delete("views", id)),
        "뷰를 지우지 못했어요."
      ),

    getPreview: (key: string) =>
      guard(
        async () => (await adapter.get("previews", key)) ?? null,
        readError
      ),

    savePreview: (key: string, blob: Blob) =>
      guard(() => adapter.put("previews", key, blob), writeError),
  }
}

export type RenderStore = ReturnType<typeof createRenderStore>

export const renderStore = createRenderStore(createIndexedDbAdapter())
export const {
  listRenders,
  saveRender,
  deleteRender,
  deleteRendersForProject,
  getRenderBlob,
  getCover: getProjectCover,
  setCover: setProjectCover,
} = renderStore
