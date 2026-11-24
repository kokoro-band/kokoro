import {
  households,
  interiorStyles,
  propertyTypes,
  roomCountOptions,
  templateSpaces,
  type DesignTemplate,
  type TemplateFilters,
  type TemplateSort,
  type TemplateSpace,
} from "../types"

export function templateFacts(template: DesignTemplate) {
  return `${template.space} · ${template.areaPyeong}평 · 방 ${template.roomCount}`
}

export const templateSortLabels: Record<TemplateSort, string> = {
  recommended: "추천순",
  newest: "최신순",
  popular: "인기순",
  "budget-asc": "예산 낮은순",
}

export const templateSorts: TemplateSort[] = [
  "recommended",
  "newest",
  "popular",
  "budget-asc",
]

export const templateSortOptions = templateSorts.map((value) => ({
  value,
  label: templateSortLabels[value],
}))

export type SpaceFilter = TemplateSpace | "전체"

export const spaceOptions: SpaceFilter[] = ["전체", ...templateSpaces]

export const filterGroups = [
  { key: "households", label: "가족형태", options: households },
  { key: "roomCounts", label: "방 개수", options: roomCountOptions },
  { key: "styles", label: "인테리어 스타일", options: interiorStyles },
  { key: "propertyTypes", label: "주거형태", options: propertyTypes },
] as const satisfies {
  key: keyof TemplateFilters
  label: string
  options: readonly string[]
}[]

export type FilterKey = keyof TemplateFilters

function withValues(
  filters: TemplateFilters,
  key: FilterKey,
  values: readonly string[]
): TemplateFilters {
  const pick = <T extends string>(options: readonly T[]) =>
    options.filter((option) => values.includes(option))
  switch (key) {
    case "households":
      return { ...filters, households: pick(households) }
    case "roomCounts":
      return { ...filters, roomCounts: pick(roomCountOptions) }
    case "styles":
      return { ...filters, styles: pick(interiorStyles) }
    case "propertyTypes":
      return { ...filters, propertyTypes: pick(propertyTypes) }
  }
}

export function withoutFilter(
  filters: TemplateFilters,
  key: FilterKey,
  value: string
) {
  const current: readonly string[] = filters[key]
  return withValues(
    filters,
    key,
    current.filter((entry) => entry !== value)
  )
}

export function withFilter(
  filters: TemplateFilters,
  key: FilterKey,
  value: string
) {
  const current: readonly string[] = filters[key]
  return withValues(filters, key, [...current, value])
}

export function activeFilters(filters: TemplateFilters) {
  return filterGroups.flatMap(({ key }) => {
    const values: readonly string[] = filters[key]
    return values.map((value) => ({ key, value }))
  })
}
