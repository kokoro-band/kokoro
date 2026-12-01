import type { LocalLayoutIntent } from "./local-ai-types"

export type ViewMode = "3d" | "2d" | "vr"
export const catalogCategories = [
  "소파",
  "테이블",
  "의자",
  "침대",
  "수납",
  "장식",
  "설비",
] as const
export const furnitureCategories = ["기타", ...catalogCategories] as const
export type Category = "전체" | (typeof furnitureCategories)[number]

/** 사진으로 잰 가구처럼 카탈로그에 없는 가구의 예약 카탈로그 ID입니다. */
export const customFurnitureId = "custom-box"

/** 미터 단위입니다. customFurnitureId 가구만 가집니다. */
export type FurnitureSize = {
  width: number
  depth: number
  height: number
}

export type Furniture = {
  id: string
  catalogId: string
  name: string
  category: Exclude<Category, "전체">
  x: number
  z: number
  rotation: number
  color: string
  size?: FurnitureSize
  flipX?: boolean
  flipZ?: boolean
  modelCatalogId?: string
  locked?: boolean
  variantId?: string
}

export type RetailProduct = {
  brand: string
  articleNumber: string
  height: number
  manufacturerUrl: string
  priceObservedOn: string
  offers: { store: string; url: string; evidence: "product-page" }[]
}

export type CatalogItem = {
  id: string
  name: string
  category: Exclude<Category, "전체">
  description: string
  price: number
  width: number
  depth: number
  color: string
  floorCovering?: "rectangular" | "round"
  commerce?: RetailProduct
  modelUrl?: string
}

export type Point2 = [x: number, z: number]

export type Wall = {
  id: string
  a: Point2
  b: Point2
  thickness: number
}

export type Opening = {
  id: string
  wallId: string
  type: "door" | "window"
  from: number
  to: number
  bottom: number
  top: number
}

export type FinishKind = "floor" | "wall"
export type FinishItem = {
  id: string
  name: string
  kind: FinishKind
  description?: string
  color: string
  roughness: number
  metalness: number
  pattern?: {
    type: "planks" | "tiles" | "herringbone" | "noise"
    /** World size in meters of one repeat of the pattern. */
    scale: number
  }
  /** Example KRW price per ㎡. */
  price: number
}

export type RoomFinishes = {
  finish?: { floor?: string; wall?: string }
  floorFinish?: string
  wallFinish?: string
  ceilingFinish?: string
}

export type RoomLabel = RoomFinishes & {
  name: string
  polygon: Point2[]
}

export type RoomModel = {
  version: 2
  unit: "m"
  wallHeight: number
  outline: Point2[]
  walls: Wall[]
  openings: Opening[]
  rooms: RoomLabel[]
  bounds: { width: number; depth: number }
  spawn?: Point2
  source?: RoomSource
}

export type RoomSource = {
  areaPyeong: number
  roomCount: number
  preset: string
}

export type ProjectFloor = {
  id: string
  name: string
  /** Height of this floor's base above the lowest floor, in meters. */
  elevation: number
  /** Floor-to-floor height in meters. Equals `room.wallHeight` when a room exists. */
  height: number
  room?: RoomModel
  furniture?: Furniture[]
}

export type Project = {
  id: string
  /** Present only for server snapshots. Local projects have no server revision. */
  revision?: number
  name: string
  roomType: string
  dimensions: { width: number; depth: number; height: number }
  room?: RoomModel
  floorPlan: {
    fileName: string
    size: number
    status: "EMPTY" | "PROCESSING" | "READY" | "FAILED"
    progress: number
    uploadedAt: string | null
  }
  furniture: Furniture[]
  floors?: ProjectFloor[]
  activeFloorId?: string
  updatedAt: string
}

export type ChatMessage = {
  id: string
  role: "assistant" | "user"
  text: string
}

export type LayoutCommand = {
  type: "ADD" | "MOVE" | "ROTATE" | "REMOVE" | "CLEAR"
  catalogId?: string | null
  furnitureId?: string | null
  x?: number | null
  z?: number | null
  rotation?: number | null
}

export type BrowserIntent = {
  action: "ADD" | "MOVE" | "ROTATE" | "REMOVE" | "CLEAR" | "UNSUPPORTED"
  catalogId: string | null
  placement:
    | "CENTER"
    | "NEAR_WINDOW"
    | "NEAR_TARGET"
    | "LEFT"
    | "RIGHT"
    | "FRONT"
    | "BACK"
    | null
  rotation: number | null
  anchorCatalogId: string | null
}

export type CommandResponse = {
  reply: string
  project: Project
  appliedActions: string[]
  commands: LayoutCommand[]
  requiresConfirmation: boolean
  proposalId: string | null
  expiresAt: string | null
  proposedCommands: LayoutCommand[]
  candidates: { furnitureId: string; name: string }[]
}

export type CommandReview = {
  response: CommandResponse
  message: string
  focus?: Point2[]
  localIntent?: LocalLayoutIntent
  intentSelections?: Record<string, string>
  candidateIntentIndex?: number
  browserIntent?: BrowserIntent
  baseKey: string
  status: "ready" | "applying" | "retry" | "stale"
  error: string
}

export type ProjectLoadState =
  | { status: "loading"; message: "" }
  | { status: "ready"; message: "" }
  | { status: "empty"; message: "" }
  | { status: "error"; message: string }

export type UploadAttempt = {
  file: File
  status: "PROCESSING" | "FAILED"
  phase: "UPLOADING" | "CONVERTING"
  progress: number
  error: string
  retryable: boolean
}
