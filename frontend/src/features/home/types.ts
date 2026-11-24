import type { Furniture, RoomModel } from "@/features/studio/types"

export type ProjectOrigin =
  | { kind: "blank" }
  | { kind: "sample" }
  | { kind: "template"; templateId: string; label: string }
  | { kind: "planType"; planTypeId: string; label: string }
  | { kind: "import"; label: string }
  | { kind: "duplicate"; label: string }
  | { kind: "ai"; label: string }
  | { kind: "legacy" }

export type ProjectMeta = {
  id: string
  createdAt: string
  openedAt: string | null
  bookmarked: boolean
  folderId: string | null
  trashedAt: string | null
  origin: ProjectOrigin
}

export type WorkspaceFolder = {
  id: string
  name: string
  createdAt: string
}

export type ProjectStats = {
  areaSquareMeters: number | null
  areaPyeong: number | null
  roomCount: number
  furnitureCount: number
  estimatedCost: number
  floorCount: number
}

export type ProjectSummary = {
  id: string
  name: string
  updatedAt: string
  room?: RoomModel
  furniture: Furniture[]
  meta: ProjectMeta
  stats: ProjectStats
}

export type ProjectSort =
  | "updated-desc"
  | "updated-asc"
  | "created-desc"
  | "created-asc"
  | "name-asc"
  | "name-desc"

export const projectSortLabels: Record<ProjectSort, string> = {
  "updated-desc": "수정 최신순",
  "updated-asc": "수정 오래된순",
  "created-desc": "생성 최신순",
  "created-asc": "생성 오래된순",
  "name-asc": "이름 오름차순",
  "name-desc": "이름 내림차순",
}

export const households = [
  "싱글라이프",
  "신혼부부",
  "미취학 자녀가 있는 집",
  "부모님과 함께 사는 집",
  "기타",
] as const
export type Household = (typeof households)[number]

export const roomCountOptions = [
  "1개",
  "1.5개",
  "2개",
  "3개",
  "4개",
  "5개 이상",
] as const
export type RoomCountOption = (typeof roomCountOptions)[number]

export const interiorStyles = [
  "모던",
  "미니멀",
  "내추럴",
  "빈티지",
  "클래식 & 앤틱",
  "미드센추리모던",
  "보헤미안",
  "럭셔리",
  "한국&아시아",
] as const
export type InteriorStyle = (typeof interiorStyles)[number]

export const propertyTypes = [
  "원룸",
  "오피스텔",
  "빌라 & 연립",
  "아파트",
  "단독주택",
  "상업공간",
  "기타",
] as const
export type PropertyType = (typeof propertyTypes)[number]

export const templateSpaces = [
  "거실",
  "거실&다이닝",
  "침실",
  "원룸",
  "서재",
  "아이방",
  "다이닝",
  "집 전체",
] as const
export type TemplateSpace = (typeof templateSpaces)[number]

export type TemplateFilters = {
  households: Household[]
  roomCounts: RoomCountOption[]
  styles: InteriorStyle[]
  propertyTypes: PropertyType[]
}

export const emptyTemplateFilters: TemplateFilters = {
  households: [],
  roomCounts: [],
  styles: [],
  propertyTypes: [],
}

export type TemplateSort = "recommended" | "newest" | "popular" | "budget-asc"

export type DesignTemplate = {
  id: string
  title: string
  summary: string
  space: TemplateSpace
  styles: InteriorStyle[]
  households: Household[]
  propertyType: PropertyType
  roomCount: RoomCountOption
  /** Exclusive area in pyeong, rounded to one decimal. */
  areaPyeong: number
  room: RoomModel
  furniture: Furniture[]
  popularity: number
  publishedAt: string
}

export type PlanVariant = "basic" | "expanded"

export type PlanTransform = {
  variant: PlanVariant
  mirrorX: boolean
  mirrorZ: boolean
}

/**
 * A representative Korean floor-plan type such as "84A". These are typical
 * layouts for a size class, not data for a real apartment complex.
 */
export type PlanType = {
  id: string
  code: string
  name: string
  description: string
  propertyType: PropertyType
  roomCount: RoomCountOption
  bathroomCount: number
  exclusiveSquareMeters: number
  supplySquareMeters: number
}
