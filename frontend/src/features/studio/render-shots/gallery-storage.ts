import { isServerMode } from "../project-api"
import { galleryProjects } from "./gallery-access"
import type { Shot } from "./types"

function openGallery(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const database = isServerMode
      ? "kokoro-render-gallery-server:" +
        (import.meta.env.VITE_API_BASE_URL || "/api")
      : "kokoro-render-gallery-local"
    const request = indexedDB.open(database, 1)
    request.onupgradeneeded = () => {
      request.result
        .createObjectStore("shots", { keyPath: "id" })
        .createIndex("project", "projectId")
      request.result.createObjectStore("images")
      request.result.createObjectStore("covers")
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

function value<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transaction<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => Promise<T>,
  signal?: AbortSignal
) {
  const db = await openGallery()
  try {
    signal?.throwIfAborted()
    const tx = db.transaction(stores, mode)
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve()
      tx.onabort = () =>
        reject(
          signal?.reason ?? tx.error ?? new Error("저장을 완료하지 못했어요.")
        )
      tx.onerror = () => reject(tx.error)
    })
    const abort = () => {
      try {
        tx.abort()
      } catch {
        /* Already committed. */
      }
    }
    signal?.addEventListener("abort", abort, { once: true })
    try {
      const [result] = await Promise.all([
        run(tx).catch((error) => {
          abort()
          throw error
        }),
        finished,
      ])
      return result
    } finally {
      signal?.removeEventListener("abort", abort)
    }
  } finally {
    db.close()
  }
}

async function accessibleShot(
  tx: IDBTransaction,
  id: string,
  allowed: Set<string> | null
) {
  const shot = await value<Shot | undefined>(tx.objectStore("shots").get(id))
  if (!shot || (allowed && !allowed.has(shot.projectId)))
    throw new Error("이 이미지를 열 수 없어요.")
  return shot
}
export async function loadGallery(current: string) {
  const allowed = await galleryProjects(current)
  return transaction(["shots", "covers"], "readonly", async (tx) => {
    const shotsStore = tx.objectStore("shots"),
      coverStore = tx.objectStore("covers")
    const [shots, covers] = await Promise.all(
      allowed
        ? ([
            Promise.all(
              [...allowed].map((id) =>
                value<Shot[]>(shotsStore.index("project").getAll(id))
              )
            ).then((groups) => groups.flat()),
            Promise.all(
              [...allowed].map((id) =>
                value<string | undefined>(coverStore.get(id))
              )
            ),
          ] as const)
        : ([
            value<Shot[]>(shotsStore.getAll()),
            value<string[]>(coverStore.getAll()),
          ] as const)
    )
    return {
      shots: shots.sort(
        (a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)
      ),
      covers: new Set(
        covers.filter((id): id is string => typeof id === "string")
      ),
    }
  })
}
export async function loadImage(id: string, current: string) {
  const allowed = await galleryProjects(current)
  return transaction(["shots", "images"], "readonly", async (tx) => {
    await accessibleShot(tx, id, allowed)
    const blob = await value<Blob | undefined>(tx.objectStore("images").get(id))
    if (!blob) throw new Error("이미지가 삭제되었어요.")
    return blob
  })
}
export async function loadPortfolioShots(
  current: string,
  ids: string[],
  signal?: AbortSignal
) {
  const allowed = await galleryProjects(current)
  if (!ids.length || (allowed && !allowed.has(current)))
    throw new Error("이 프로젝트의 사진을 내보낼 수 없어요.")
  return transaction(
    ["shots", "images"],
    "readonly",
    (tx) =>
      Promise.all(
        ids.map(async (id) => {
          const shot = await accessibleShot(tx, id, allowed)
          if (shot.projectId !== current)
            throw new Error("현재 프로젝트의 사진만 선택해 주세요.")
          const image = await value<Blob | undefined>(
            tx.objectStore("images").get(id)
          )
          if (!image || image.type !== "image/png")
            throw new Error("렌더샷 원본을 불러오지 못했어요.")
          return { shot, image }
        })
      ),
    signal
  )
}
export async function storeShot(shot: Shot, image: Blob, signal: AbortSignal) {
  const allowed = await galleryProjects(shot.projectId)
  if (allowed && !allowed.has(shot.projectId))
    throw new Error("이 프로젝트에 저장할 수 없어요.")
  return transaction(
    ["shots", "images", "covers"],
    "readwrite",
    async (tx) => {
      await Promise.all([
        value(tx.objectStore("shots").add(shot)),
        value(tx.objectStore("images").add(image, shot.id)),
      ])
      const covers = tx.objectStore("covers")
      if (!(await value(covers.get(shot.projectId))))
        await value(covers.put(shot.id, shot.projectId))
    },
    signal
  )
}
export async function chooseCover(id: string, current: string) {
  const allowed = await galleryProjects(current)
  return transaction(["shots", "covers"], "readwrite", async (tx) => {
    const shot = await accessibleShot(tx, id, allowed)
    await value(tx.objectStore("covers").put(shot.id, shot.projectId))
  })
}
export async function deleteShot(id: string, current: string) {
  const allowed = await galleryProjects(current)
  return transaction(["shots", "images", "covers"], "readwrite", async (tx) => {
    const shot = await accessibleShot(tx, id, allowed)
    const shots = tx.objectStore("shots"),
      covers = tx.objectStore("covers")
    await Promise.all([
      value(shots.delete(id)),
      value(tx.objectStore("images").delete(id)),
    ])
    if ((await value(covers.get(shot.projectId))) !== id) return
    const remaining = await value<Shot[]>(
      shots.index("project").getAll(shot.projectId)
    )
    remaining.sort((a, b) => b.createdAt - a.createdAt)
    if (remaining[0]) await value(covers.put(remaining[0].id, shot.projectId))
    else await value(covers.delete(shot.projectId))
  })
}
