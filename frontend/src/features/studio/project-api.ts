import { authRequired, currentSession } from "@/lib/auth-session"
import { ApiError, request, UPLOAD_TIMEOUT_MS } from "@/lib/http-client"

import { catalog, furnitureSize, sampleProject } from "./data"
import {
  assertFurnitureCount,
  chatInputError,
  projectNameError,
} from "./input-limits"
import { withObjectParticle } from "./format"
import {
  canonicalProject,
  floorList,
  isUpperFloorActive,
  projectOnFloor,
} from "./floors"
import { parseFurnitureCatalog } from "./furniture-catalog"
import { WriteCancelledError } from "./project-write-queue"
import { findFreePlacement } from "./furniture-motion"
import { containsPoint } from "./house-navigation"
import { labelPoint } from "./room-builder"
import { sampleRoom } from "./sample-room"
import type {
  CatalogItem,
  CommandResponse,
  Furniture,
  LayoutCommand,
  Point2,
  Project,
  RoomModel,
} from "./types"
import type { LocalLayoutIntent } from "./local-ai"
import { commandLayoutKey, CommandReviewExpiredError } from "./command-review"
import {
  forgetLocalProjects,
  currentWriteGuard,
  wasLocalProjectRemoved,
  withProjectLock,
  legacyProjectKey,
  readActiveLocalProjectId,
  readLocalProject,
  rememberActiveLocalProject,
  writeLocalProject,
} from "./local-project-store"
import {
  assertFurnitureWrite,
  maxStoredProjectLength,
  parseStoredProject,
  assertRoomFinishes,
} from "./project-validation"

const activeProjectStorageKey = "kokoro-active-server-project-v1"
export const isServerMode = import.meta.env.VITE_API_MODE === "server"
const projectIdPattern = /^[A-Za-z0-9_-]{1,64}$/

function projectPath(projectId: string) {
  if (!projectIdPattern.test(projectId)) {
    throw new Error("올바르지 않은 프로젝트 ID입니다.")
  }
  return `/projects/${projectId}`
}

export function readSavedProject(projectId?: string): Project {
  return readSavedProjectWithRecovery(projectId).project
}

export function readSavedProjectWithRecovery(projectId?: string): {
  project: Project
  recovery: "corrupt" | "unavailable" | null
} {
  const fallback = () => {
    forgetLocalProjects(sampleProject.id)
    return structuredClone(sampleProject)
  }
  let id = projectId ?? null
  if (id === null) {
    try {
      // Probe storage first so a denied read is not mistaken for first use.
      const legacyRaw = localStorage.getItem(legacyProjectKey)
      id = readActiveLocalProjectId()
      if (id === null)
        return {
          project: fallback(),
          recovery: legacyRaw === null ? null : "corrupt",
        }
    } catch {
      return { project: fallback(), recovery: "unavailable" }
    }
  }
  const result = readLocalProject(id)
  if (result.project) return { project: result.project, recovery: null }
  if (result.recovery === "missing")
    return { project: fallback(), recovery: null }
  return { project: fallback(), recovery: result.recovery }
}

/** The revision check and the write happen under the project's cross-tab lock. */
function persistProject(project: Project) {
  const isOpen = currentWriteGuard()
  return withProjectLock(project.id, async () => {
    // The editor may have closed while this save waited for the lock.
    if (!isOpen()) throw new WriteCancelledError()
    return writeChecked(project)
  })
}

function writeChecked(project: Project) {
  if (wasLocalProjectRemoved(project.id))
    throw new Error(
      "다른 곳에서 삭제한 프로젝트라 저장하지 않았어요. 편집 내용은 화면에 남아 있어요."
    )
  assertFurnitureWrite(project.furniture)
  // Like the server, a save must start from the stored revision, so a tab
  // that missed another tab's save stops with a conflict.
  const current = readLocalProject(project.id).project
  if (current && (current.revision ?? 0) !== (project.revision ?? 0))
    throw new ApiError(
      "다른 탭에서 프로젝트가 바뀌었어요. 최신 내용을 확인해 주세요.",
      409,
      false
    )
  // The editor never renames; keep a name changed from the project list.
  const stored = canonicalProject({
    ...project,
    name: current?.name ?? project.name,
    revision: (current?.revision ?? 0) + 1,
  })
  for (const floor of stored.floors ?? [])
    if (floor.furniture) assertFurnitureWrite(floor.furniture)
  const validated = parseStoredProject(stored)
  const raw = JSON.stringify(validated)
  if (raw.length > maxStoredProjectLength)
    throw new Error(
      "프로젝트가 너무 커서 기기에 저장하지 못했어요. 항목 수를 줄여 주세요."
    )
  try {
    writeLocalProject(validated)
  } catch (cause) {
    const quota = cause instanceof Error && cause.name === "QuotaExceededError"
    throw new Error(
      quota
        ? "기기의 저장 공간이 부족해 저장하지 못했어요. 편집 내용은 화면에 남아 있어요. 공간을 확보한 뒤 다시 저장해 주세요."
        : "기기 저장소에 저장하지 못했어요. 편집 내용은 화면에 남아 있어요. 브라우저 저장 권한을 확인한 뒤 다시 저장해 주세요.",
      { cause }
    )
  }
  rememberActiveLocalProject(validated.id)
  return projectOnFloor(validated, project.activeFloorId)
}

function putFloors(project: Project) {
  const stored = canonicalProject(project)
  for (const floor of stored.floors ?? [])
    if (floor.furniture) assertFurnitureWrite(floor.furniture)
  return request<Project>({
    url: `${projectPath(project.id)}/floors`,
    method: "PUT",
    data: {
      room: stored.room ?? null,
      furniture: stored.furniture,
      floors: stored.floors ?? floorList(stored),
      expectedRevision: requireProjectRevision(project),
    },
  }).then((saved) => onFloor(saved, project))
}

export async function saveFloors(project: Project): Promise<Project> {
  assertFurnitureWrite(project.furniture)
  if (project.room) assertRoomFinishes(project.room)
  const updated = { ...project, updatedAt: new Date().toISOString() }
  return isServerMode ? putFloors(updated) : persistProject(updated)
}

function onFloor(saved: Project, sent: Project) {
  return projectOnFloor(
    validateServerProject(saved, sent.id, sent.revision),
    sent.activeFloorId
  )
}

function floorField(project: Project) {
  return isUpperFloorActive(project) ? { floorId: project.activeFloorId } : {}
}

/** Signed-in builds remember one project per account, so another account never inherits it. */
function activeProjectKey() {
  if (!authRequired) return activeProjectStorageKey
  const session = currentSession()
  return session ? `${activeProjectStorageKey}:${session.username}` : null
}

export function readActiveProjectId(): string | null {
  const key = activeProjectKey()
  if (!key) return null
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function rememberActiveProject(projectId: string) {
  const key = activeProjectKey()
  if (!key) return
  try {
    localStorage.setItem(key, projectId)
  } catch {
    // The open project still works when browser storage is unavailable.
  }
}

/** Drops a remembered project the server no longer has, such as after a database reset. */
export function forgetActiveProject() {
  const key = activeProjectKey()
  if (!key) return
  try {
    localStorage.removeItem(key)
  } catch {
    // Nothing was remembered.
  }
}

/** The signed-in account's projects, most recently updated first. */
export function listProjects() {
  return request<Project[]>({ url: "/projects" }).then((projects) => {
    if (!Array.isArray(projects))
      throw new Error("프로젝트 목록을 읽지 못했어요.")
    return projects.map((project) => validateServerProject(project))
  })
}

export function getProject(projectId: string) {
  return request<Project>({ url: projectPath(projectId) }).then((project) =>
    validateServerProject(project, projectId)
  )
}

export async function renameServerProject(
  project: Project,
  name: string
): Promise<Project> {
  const revision = requireProjectRevision(project)
  const result = await request<Project>({
    url: projectPath(project.id),
    method: "PATCH",
    data: { name, expectedRevision: revision },
  })
  return validateServerProject(result, project.id, revision + 1)
}

export async function copyServerProject(
  project: Project,
  name: string
): Promise<Project> {
  const result = validateServerProject(
    await request<Project>({
      url: `${projectPath(project.id)}/duplicate`,
      method: "POST",
      data: name ? { name } : {},
    })
  )
  if (result.id === project.id)
    throw new Error("새 사본의 프로젝트를 확인하지 못했어요.")
  return result
}

export function requireProjectRevision(project: Project): number {
  const revision = project?.revision
  if (
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  )
    throw new Error(
      "서버 프로젝트 버전을 확인할 수 없어요. 최신 서버로 연결한 뒤 다시 불러와 주세요."
    )
  return revision
}

function validateServerProject(
  project: Project,
  projectId?: string,
  minimumRevision = 0
): Project {
  if (requireProjectRevision(project) < minimumRevision)
    throw new Error(
      "이전 버전의 서버 응답은 적용하지 않았어요. 최신 내용을 확인해 주세요."
    )
  if (
    !project ||
    typeof project.id !== "string" ||
    !projectIdPattern.test(project.id) ||
    (projectId && project.id !== projectId)
  )
    throw new Error("다른 프로젝트의 응답이라 적용하지 않았어요.")
  return withRoomLabels(project)
}

// The server accepts a room without labels; the editor always reads a list.
function withRoomLabels(project: Project) {
  const labeled = (room: RoomModel) =>
    Array.isArray(room.rooms) ? room : { ...room, rooms: [] }
  return {
    ...project,
    ...(project.room ? { room: labeled(project.room) } : {}),
    ...(project.floors
      ? {
          floors: project.floors.map((floor) =>
            floor.room ? { ...floor, room: labeled(floor.room) } : floor
          ),
        }
      : {}),
  }
}

function validateCommandResponse(response: CommandResponse, project: Project) {
  return { ...response, project: onFloor(response.project, project) }
}

export async function saveProject(project: Project): Promise<Project> {
  assertFurnitureWrite(project.furniture)
  const updated = { ...project, updatedAt: new Date().toISOString() }
  if (isServerMode) {
    if (isUpperFloorActive(project)) return putFloors(project)
    return request<Project>({
      url: `${projectPath(project.id)}/layout`,
      method: "PUT",
      data: {
        furniture: project.furniture,
        expectedRevision: requireProjectRevision(project),
      },
    }).then((saved) => onFloor(saved, project))
  }
  return persistProject(updated)
}

export async function saveRoom(
  project: Project,
  room: RoomModel,
  furniture?: Furniture[]
) {
  assertRoomFinishes(room)
  if (furniture) assertFurnitureWrite(furniture)
  const updated = {
    ...project,
    room,
    furniture: furniture ?? project.furniture,
    updatedAt: new Date().toISOString(),
  }
  if (isServerMode) {
    if (isUpperFloorActive(project)) return putFloors(updated)
    return request<Project>({
      url: `${projectPath(project.id)}/room`,
      method: "PUT",
      data: {
        room,
        ...(furniture ? { furniture } : {}),
        expectedRevision: requireProjectRevision(project),
      },
    }).then((saved) => onFloor(saved, project))
  }
  return persistProject(updated)
}

export async function uploadPlan(
  project: Project,
  file: File
): Promise<Project> {
  if (isServerMode) {
    const body = new FormData()
    body.append("file", file)
    return request<Project>({
      url: `${projectPath(project.id)}/floor-plan`,
      method: "POST",
      data: body,
      timeout: UPLOAD_TIMEOUT_MS,
    }).then((saved) => onFloor(saved, project))
  }
  return {
    ...project,
    room: sampleRoom,
    floorPlan: {
      fileName: file.name,
      size: file.size,
      status: "READY",
      progress: 100,
      uploadedAt: new Date().toISOString(),
    },
  }
}

export async function createProject(name: string): Promise<Project> {
  const error = projectNameError(name)
  if (error) throw new Error(error)
  const project: Project = {
    ...structuredClone(sampleProject),
    id: crypto.randomUUID(),
    name,
    room: undefined,
    furniture: [],
    floorPlan: {
      fileName: "",
      size: 0,
      status: "EMPTY",
      progress: 0,
      uploadedAt: null,
    },
  }
  if (!isServerMode) return project
  return request<Project>({
    url: "/projects",
    method: "POST",
    data: { name, roomType: project.roomType, dimensions: project.dimensions },
  }).then((saved) => validateServerProject(saved))
}

export function makeFurniture(
  catalogId: string,
  x = 0,
  z = 0,
  variantId?: string
) {
  const item = catalog.find((entry) => entry.id === catalogId) ?? catalog[0]
  const variant = item.variants?.find((entry) => entry.id === variantId)
  return {
    id: crypto.randomUUID(),
    catalogId: item.id,
    name: item.name,
    category: item.category,
    x,
    z,
    rotation: 0,
    color: variant?.color ?? item.color,
    ...(variant ? { variantId: variant.id } : {}),
  }
}

export async function sendCommand(
  project: Project,
  message: string,
  focus?: Point2[],
  furnitureId?: string
): Promise<CommandResponse> {
  const error = chatInputError(message)
  if (error) throw new Error(error)
  if (isServerMode) {
    return request<CommandResponse>({
      url: `${projectPath(project.id)}/layout/commands`,
      method: "POST",
      data: {
        message,
        expectedRevision: requireProjectRevision(project),
        ...(furnitureId ? { furnitureId } : {}),
        ...floorField(project),
      },
    }).then((response) => validateCommandResponse(response, project))
  }

  const normalized = message.replaceAll(" ", "")
  const bounds = project.room?.bounds ?? {
    width: project.dimensions.width,
    depth: project.dimensions.depth,
  }
  // 방을 보고 있을 때는 그 방 안에만 가구를 놓습니다.
  const area = focus?.length
    ? {
        x: Math.min(...focus.map(([x]) => x)),
        z: Math.min(...focus.map(([, z]) => z)),
        width:
          Math.max(...focus.map(([x]) => x)) -
          Math.min(...focus.map(([x]) => x)),
        depth:
          Math.max(...focus.map(([, z]) => z)) -
          Math.min(...focus.map(([, z]) => z)),
      }
    : { x: 0, z: 0, ...bounds }
  const at = (widthRatio: number, depthRatio: number): [number, number] => {
    const x = area.x + area.width * widthRatio
    const z = area.z + area.depth * depthRatio
    const [safeX, safeZ] =
      focus?.length && !containsPoint(focus, x, z) ? labelPoint(focus) : [x, z]
    return [Math.round(safeX * 10) / 10, Math.round(safeZ * 10) / 10]
  }
  // 방을 보고 있을 때는 그 방의 가구만 바꾸고 다른 방 가구는 그대로 둡니다.
  const inFocus = (item: Furniture) =>
    !focus?.length || containsPoint(focus, item.x, item.z)
  let furniture = [...project.furniture]
  const actions: string[] = []
  const missing: string[] = []
  const blocked: string[] = []
  const focusRoom = focus?.length ? { name: "", polygon: focus } : null
  /** Same free-floor search as the catalog; null when nothing fits. */
  const place = (item: Furniture) =>
    findFreePlacement({ ...project, furniture }, item, focusRoom)
  const targets = [
    { word: "소파", id: "sofa-cloud", spot: at(0.27, 0.68) },
    { word: "테이블", id: "table-oak", spot: at(0.55, 0.5) },
    { word: "의자", id: "chair-shell", spot: at(0.72, 0.32) },
    { word: "침대", id: "bed-linen", spot: at(0.28, 0.35) },
    { word: "책상", id: "table-writing", spot: at(0.7, 0.3) },
    { word: "화분", id: "plant-olive", spot: at(0.84, 0.75) },
    { word: "램프", id: "lamp-arc", spot: at(0.16, 0.35) },
  ]
  const moving = normalized.includes("옮") || normalized.includes("이동")
  const rotating = normalized.includes("회전")
  const removing =
    normalized.includes("삭제") ||
    normalized.includes("지워") ||
    normalized.includes("빼줘")
  const aliases: Record<string, string[]> = {
    화분: ["화분", "식물"],
  }
  const wordsFor = (word: string) => aliases[word] ?? [word]
  // "소파 옆에 화분"의 소파는 기준 가구라서 새로 놓거나 바꾸지 않습니다.
  const anchorTarget = targets.find((target) =>
    wordsFor(target.word).some(
      (word) =>
        normalized.includes(`${word}옆`) || normalized.includes(`${word}의옆`)
    )
  )
  const matchesTarget = (word: string) =>
    word !== anchorTarget?.word &&
    wordsFor(word).some((alias) => normalized.includes(alias))
  const categoryOf = (catalogId: string) =>
    catalog.find((entry) => entry.id === catalogId)?.category
  const anchors = anchorTarget
    ? project.furniture.filter(
        (item) => inFocus(item) && item.category === categoryOf(anchorTarget.id)
      )
    : []
  if (anchorTarget && !removing && anchors.length !== 1)
    return {
      ...emptyCommandResponse(project),
      reply: anchors.length
        ? `기준이 될 ${withObjectParticle(anchorTarget.word)} 하나로 정할 수 없어요. 배치는 유지했어요.`
        : `기준이 될 ${withObjectParticle(anchorTarget.word)} ${focus?.length ? "이 방에서 " : ""}찾지 못했어요. 배치는 유지했어요.`,
    }
  /** Free spot touching one side of the anchor, or null when none is near. */
  const besideAnchor = (item: Furniture) => {
    const anchor = anchors[0]
    const a = furnitureSize(anchor)
    const b = furnitureSize(item)
    if (!a || !b) return null
    const turned = Math.round(anchor.rotation / 90) % 2 === 1
    const dx = ((turned ? a.depth : a.width) + b.width) / 2 + 0.1
    const dz = ((turned ? a.width : a.depth) + b.depth) / 2 + 0.1
    const spots: Point2[] = [
      [anchor.x + dx, anchor.z],
      [anchor.x - dx, anchor.z],
      [anchor.x, anchor.z + dz],
      [anchor.x, anchor.z - dz],
    ]
    // "옆"은 같은 방 안입니다. 벽 너머 옆방으로 밀려나면 안 됩니다.
    const room =
      focusRoom ??
      project.room?.rooms.find((entry) =>
        containsPoint(entry.polygon, anchor.x, anchor.z)
      )
    for (const [x, z] of spots) {
      const placed = findFreePlacement(
        { ...project, furniture },
        { ...item, x, z },
        room
      )
      if (placed && Math.hypot(placed.x - x, placed.z - z) <= 0.75)
        return placed
    }
    return null
  }
  // "창가"는 방 크기의 비율이 아니라 도면에 있는 실제 창 앞자리입니다.
  const byWindow = !anchorTarget && normalized.includes("창가")
  const windowless: string[] = []
  const windowBlocked: string[] = []
  /**
   * Free spot just inside a real window, nearest to `from` first. Looks in the
   * focused room, or in the whole house when no room is focused.
   */
  const besideWindow = (item: Furniture, from: Point2, label: string) => {
    const size = furnitureSize(item)
    const reach = Math.max(size?.width ?? 0.6, size?.depth ?? 0.6) / 2 + 0.1
    const spots = (project.room?.openings ?? []).flatMap((opening) => {
      const wall = project.room?.walls.find(
        (entry) => entry.id === opening.wallId
      )
      if (opening.type !== "window" || !wall) return []
      const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
      if (!length) return []
      const along: Point2 = [
        (wall.b[0] - wall.a[0]) / length,
        (wall.b[1] - wall.a[1]) / length,
      ]
      const offset = wall.thickness / 2 + reach
      // The middle of the window first, then towards either end of it.
      return [0.5, 0.25, 0.75].flatMap((ratio) => {
        const distance = opening.from + (opening.to - opening.from) * ratio
        const x = wall.a[0] + along[0] * distance
        const z = wall.a[1] + along[1] * distance
        return [-1, 1].flatMap((side): Point2[] => {
          const spot: Point2 = [
            x - along[1] * offset * side,
            z + along[0] * offset * side,
          ]
          const inside = focus?.length
            ? containsPoint(focus, ...spot)
            : !project.room?.outline.length ||
              containsPoint(project.room.outline, ...spot)
          return inside ? [spot] : []
        })
      })
    })
    if (!spots.length) {
      windowless.push(label)
      return null
    }
    spots.sort(
      (a, b) =>
        Math.hypot(a[0] - from[0], a[1] - from[1]) -
        Math.hypot(b[0] - from[0], b[1] - from[1])
    )
    for (const [x, z] of spots) {
      // Stay in the window's own room; do not slide through a wall.
      const room =
        focusRoom ??
        project.room?.rooms.find((entry) => containsPoint(entry.polygon, x, z))
      const placed = findFreePlacement(
        { ...project, furniture },
        { ...item, x, z },
        room
      )
      if (placed && Math.hypot(placed.x - x, placed.z - z) <= 0.75)
        return placed
    }
    windowBlocked.push(label)
    return null
  }
  /** Null means the request cannot be met; the caller keeps the layout. */
  const position = (item: Furniture, from: Point2, label: string) => {
    if (byWindow) return besideWindow(item, from, label)
    const placed = anchorTarget ? besideAnchor(item) : place(item)
    if (!placed) blocked.push(label)
    return placed
  }
  if (moving || rotating || removing) {
    const matches = project.furniture.filter(
      (item) =>
        inFocus(item) &&
        targets.some(
          (target) =>
            matchesTarget(target.word) &&
            item.category === categoryOf(target.id)
        )
    )
    if (!furnitureId && matches.length > 1)
      return {
        ...emptyCommandResponse(project),
        reply: "어떤 가구를 바꿀지 골라 주세요.",
        candidates: matches.map((item) => ({
          furnitureId: item.id,
          name: item.name,
        })),
      }
    if (furnitureId && !matches.some((item) => item.id === furnitureId))
      throw new Error("대상 가구가 바뀌었어요. 다시 요청해 주세요.")
  }
  const clearing =
    normalized.includes("비워") || normalized.includes("전부삭제")
  const lockedNames = new Set<string>()
  if (clearing) {
    for (const item of furniture.filter(inFocus))
      if (item.locked) lockedNames.add(item.name)
    furniture = furniture.filter((item) => item.locked || !inFocus(item))
    if (furniture.length < project.furniture.length || !lockedNames.size)
      actions.push(
        lockedNames.size
          ? "잠금이 풀린 가구를 비웠어요"
          : focus?.length
            ? "이 방의 가구를 모두 비웠어요"
            : "가구를 모두 비웠어요"
      )
  } else {
    for (const target of targets) {
      const matches = matchesTarget(target.word)
      if (!matches) continue
      const [x, z] = target.spot
      const existing = furniture.find(
        (item) =>
          (!furnitureId || item.id === furnitureId) &&
          inFocus(item) &&
          item.category ===
            catalog.find((entry) => entry.id === target.id)?.category
      )
      if ((moving || rotating || removing) && !existing) {
        if (focus?.length) missing.push(target.word)
        continue
      }
      if (existing?.locked && (moving || rotating || removing)) {
        lockedNames.add(existing.name)
        continue
      }
      if (removing) {
        if (existing) {
          furniture = furniture.filter((item) => item.id !== existing.id)
          actions.push(`${existing.name} 삭제`)
        }
        continue
      }
      if (existing && (moving || rotating)) {
        const target = rotating
          ? {
              ...existing,
              rotation:
                ((Number(normalized.match(/(-?\d+)도/)?.[1] ?? 90) % 360) +
                  360) %
                360,
            }
          : { ...existing, x, z }
        const placed = rotating
          ? place(target)
          : position(target, [existing.x, existing.z], existing.name)
        if (!rotating && !placed) continue
        // A turn keeps its spot; it must not quietly slide somewhere else.
        if (
          !placed ||
          (rotating && (placed.x !== existing.x || placed.z !== existing.z))
        ) {
          blocked.push(target.name)
          continue
        }
        furniture = furniture.map((item) =>
          item.id === existing.id ? placed : item
        )
        actions.push(
          `${existing.name} ${rotating ? "방향을" : "위치를"} 조정했어요`
        )
      } else {
        const placed = position(
          makeFurniture(target.id, x, z),
          [x, z],
          target.word
        )
        if (!placed) continue
        furniture.push(placed)
        actions.push(`${withObjectParticle(target.word)} 놓았어요`)
      }
    }
    if (
      normalized.includes("미니멀") &&
      actions.length === 0 &&
      !lockedNames.size
    ) {
      furniture = furniture.filter((item) => item.locked || !inFocus(item))
      const preset = [
        makeFurniture("sofa-cloud", ...at(0.28, 0.68)),
        makeFurniture("table-oak", ...at(0.55, 0.5)),
        makeFurniture("plant-olive", ...at(0.84, 0.76)),
      ]
      for (const item of preset) {
        const placed = place(item)
        if (placed) furniture.push(placed)
        else blocked.push(item.name)
      }
      if (blocked.length < preset.length)
        actions.push("소파와 테이블과 식물로 간결한 배치를 만들었어요")
    }
  }
  assertFurnitureCount(furniture.length)
  const blockedNote = [
    ...[...lockedNames].map((name) => `${name} 가구가 잠겨 있어요`),
    ...(blocked.length
      ? [
          `이 공간에는 ${blocked.map(withObjectParticle).join(", ")} 놓을 자리가 없어요`,
        ]
      : []),
    ...(windowBlocked.length
      ? [
          `창가에는 ${windowBlocked.map(withObjectParticle).join(", ")} 놓을 자리가 없어요`,
        ]
      : []),
    ...(windowless.length
      ? [focus?.length ? "이 방에는 창이 없어요" : "도면에 창이 없어요"]
      : []),
  ]
  const commands: LayoutCommand[] = [
    ...project.furniture
      .filter((item) => !furniture.some((next) => next.id === item.id))
      .map((item): LayoutCommand => ({ type: "REMOVE", furnitureId: item.id })),
    ...furniture
      .filter(
        (item) =>
          JSON.stringify(item) !==
          JSON.stringify(
            project.furniture.find((before) => before.id === item.id)
          )
      )
      .map((item): LayoutCommand => ({
        type: project.furniture.some((before) => before.id === item.id)
          ? rotating
            ? "ROTATE"
            : "MOVE"
          : "ADD",
        catalogId: item.catalogId,
        furnitureId: item.id,
        x: item.x,
        z: item.z,
        rotation: item.rotation,
      })),
  ]
  if (clearing && !focus?.length && !lockedNames.size)
    commands.splice(0, commands.length, { type: "CLEAR" })
  const result: CommandResponse = {
    ...emptyCommandResponse(project),
    reply: actions.length
      ? `${[...actions, ...blockedNote].join(". ")}. 가구를 끌어서 옮기거나 선택한 가구에서 위치를 바꿔 보세요.`
      : blockedNote.length
        ? `${blockedNote.join(". ")}. 배치는 유지했어요.`
        : missing.length
          ? `이 방에서 ${missing.map(withObjectParticle).join(", ")} 찾지 못했어요. 다른 방의 가구는 그 방에서 바꿔 주세요.`
          : removing
            ? "삭제할 가구를 찾지 못했어요. 현재 가구 이름을 확인해 주세요."
            : "소파, 테이블, 의자, 화분, 램프, 침대, 책상을 놓을 수 있어요. ‘창가에 의자를 옮겨줘’처럼 말해 보세요.",
    project: { ...project, furniture },
    commands,
    appliedActions: actions,
  }
  if (
    commands.some(
      (command) => command.type === "CLEAR" || command.type === "REMOVE"
    )
  ) {
    return proposeLocalCommand(
      project,
      result.project,
      commands,
      "가구를 지우기 전에 내용을 확인해 주세요.",
      actions
    )
  }
  return result
}

function emptyCommandResponse(project: Project): CommandResponse {
  return {
    reply: "",
    project,
    appliedActions: [],
    commands: [],
    requiresConfirmation: false,
    proposalId: null,
    expiresAt: null,
    proposedCommands: [],
    candidates: [],
  }
}

/** A local preview stays in memory until the existing confirmation path saves it. */
export function proposeLocalCommand(
  project: Project,
  proposed: Project,
  commands: LayoutCommand[],
  reply: string,
  appliedActions: string[]
): CommandResponse {
  if (isServerMode)
    throw new Error("서버 모드에서는 로컬 제안을 만들 수 없어요.")
  assertFurnitureCount(proposed.furniture.length)
  if (!commands.length || proposed.id !== project.id)
    throw new Error("확인할 배치 변경이 없어요.")
  for (const [id, proposal] of localProposals)
    if (proposal.expires <= Date.now()) localProposals.delete(id)
  if (localProposals.size >= 50)
    localProposals.delete(localProposals.keys().next().value!)
  const proposalId = crypto.randomUUID()
  const expires = Date.now() + 5 * 60_000
  localProposals.set(proposalId, {
    baseKey: commandLayoutKey(project),
    expires,
    result: structuredClone({
      ...emptyCommandResponse(project),
      reply,
      commands,
      appliedActions,
      project: proposed,
    }),
    consumed: false,
  })
  return {
    ...emptyCommandResponse(project),
    reply,
    requiresConfirmation: true,
    proposalId,
    expiresAt: new Date(expires).toISOString(),
    proposedCommands: commands,
  }
}

const localProposals = new Map<
  string,
  {
    baseKey: string
    expires: number
    result: CommandResponse
    consumed: boolean
  }
>()

/** Server coordinates and persistence are resolved only by the proposal/confirm API. */
export async function sendLayoutIntent(
  project: Project,
  intent: LocalLayoutIntent,
  selections?: Record<string, string>,
  signal?: AbortSignal
): Promise<CommandResponse> {
  const response = await request<CommandResponse>({
    url: `${projectPath(project.id)}/layout/intents`,
    signal,
    method: "POST",
    data: {
      intent,
      ...(selections ? { selections } : {}),
      expectedRevision: requireProjectRevision(project),
      ...floorField(project),
    },
  })
  validateCommandResponse(response, project)
  // A model rejection comes back as guidance only: no proposal, no candidates, nothing changed.
  const declined = intent.reject !== undefined
  if (
    !declined &&
    !response.requiresConfirmation &&
    !response.candidates?.length
  )
    throw new Error("확인할 제안이 올바르지 않아요. 배치는 그대로예요.")
  if (
    declined &&
    (response.requiresConfirmation ||
      response.proposalId ||
      response.candidates?.length ||
      response.proposedCommands?.length)
  )
    throw new Error("거절한 요청에 제안이 왔어요. 배치는 그대로예요.")
  if (commandLayoutKey(response.project) !== commandLayoutKey(project))
    throw new Error("제안 응답의 배치가 달라 적용하지 않았어요.")
  return response
}

export async function confirmCommand(
  project: Project,
  proposalId: string
): Promise<CommandResponse> {
  if (isServerMode)
    return request<CommandResponse>({
      url: `${projectPath(project.id)}/layout/commands/confirm`,
      method: "POST",
      data: { proposalId },
    }).then((response) => validateCommandResponse(response, project))
  const proposal = localProposals.get(proposalId)
  if (!proposal || proposal.result.project.id !== project.id)
    throw new CommandReviewExpiredError()
  if (proposal.consumed)
    return {
      ...emptyCommandResponse(project),
      reply: "이미 처리된 요청이에요.",
    }
  if (
    !proposal.consumed &&
    (proposal.expires <= Date.now() ||
      proposal.baseKey !== commandLayoutKey(project))
  )
    throw new CommandReviewExpiredError()
  const saved = await saveProject(structuredClone(proposal.result.project))
  proposal.consumed = true
  return {
    ...structuredClone(proposal.result),
    project: saved,
    proposalId,
    expiresAt: new Date(proposal.expires).toISOString(),
  }
}

export async function fetchFurnitureCatalog(
  signal?: AbortSignal
): Promise<CatalogItem[]> {
  if (!isServerMode) return catalog
  return parseFurnitureCatalog(
    await request<unknown>({ url: "/furniture-catalog", signal })
  )
}
