import { round, squareMetersPerPyeong } from "@/features/studio/room-builder"
import { formatArea, planTypes } from "./plan-types"
import { designTemplates } from "./templates"
import type {
  DesignTemplate,
  Household,
  InteriorStyle,
  PlanType,
  PropertyType,
  RoomCountOption,
  TemplateSpace,
} from "./types"

const styleRules: [InteriorStyle, RegExp][] = [
  ["모던", /모던/],
  ["미니멀", /미니멀/],
  ["내추럴", /내추럴|우드/],
  ["빈티지", /빈티지|레트로/],
  ["클래식 & 앤틱", /클래식|앤틱/],
  ["미드센추리모던", /미드\s*센추리/],
  ["보헤미안", /보헤미안/],
  ["럭셔리", /럭셔리|고급/],
  ["한국&아시아", /한옥|동양/],
]

const householdRules: [Household, RegExp][] = [
  ["싱글라이프", /혼자|(?<!\d)1\s*인|싱글라이프/],
  ["신혼부부", /신혼/],
  ["미취학 자녀가 있는 집", /아이(?!디어)|아기|유치원|미취학/],
  ["부모님과 함께 사는 집", /부모님/],
]

const propertyRules: [PropertyType, RegExp][] = [
  ["오피스텔", /오피스텔/],
  ["빌라 & 연립", /빌라|연립/],
  ["아파트", /아파트/],
  ["단독주택", /주택/],
  ["상업공간", /상가|사무실|상업\s*공간/],
]

const spaceRules: [TemplateSpace, RegExp][] = [
  ["거실&다이닝", /거실\s*(?:[&·+,]|과|과\s*함께|겸)\s*다이닝/],
  ["거실", /거실/],
  ["침실", /침실|안방/],
  ["서재", /서재|홈\s*오피스|작업실/],
  ["아이방", /아이\s*방|아기\s*방/],
  ["다이닝", /다이닝|식탁/],
  ["집 전체", /집\s*전체|집\s*전부/],
  ["원룸", /원룸/],
]

function signals<T>(text: string, rules: [T, RegExp][]) {
  return rules
    .flatMap(([value, pattern]) => {
      const index = text.search(pattern)
      return index < 0 ? [] : [{ value, index }]
    })
    .sort((a, b) => a.index - b.index)
    .map(({ value }) => value)
}

function roomCountOption(text: string): RoomCountOption | null {
  const numeric =
    /방\s*(\d+(?:\.\d+)?)(?:\s*개)?(?![\d.평]|\s*(?:평|m2|제곱\s*미터))/.exec(
      text
    )
  const size = Number(numeric?.[1])
  if (size >= 5) return "5개 이상"
  if (size === 1.5 || size === 1 || size === 2 || size === 3 || size === 4)
    return `${size}개`
  if (/1\.5\s*룸/.test(text)) return "1.5개"
  if (/쓰리룸|스리룸/.test(text)) return "3개"
  if (/투룸/.test(text)) return "2개"
  if (/원룸/.test(text)) return "1개"
  return null
}

export function parseStartPrompt(text: string) {
  const normalized = text.normalize("NFKC").toLowerCase().trim()
  const area = /(?<![\d.-])(\d+(?:\.\d+)?)\s*(평|m2|제곱\s*미터)/.exec(
    normalized
  )
  const size = Number(area?.[1])
  const hasArea = Boolean(area && Number.isFinite(size) && size > 0)
  const areaPyeong = hasArea
    ? area?.[2] === "평"
      ? round(size, 1)
      : formatArea(size).pyeong
    : null
  // Listings quote 평 as supply area ("34평" is the 84㎡ type) and ㎡ as exclusive area.
  const areaBasis: "supply" | "exclusive" | null = !hasArea
    ? null
    : area?.[2] === "평" && !/전용/.test(normalized)
      ? "supply"
      : "exclusive"
  const areaLabel = !hasArea
    ? null
    : area?.[2] === "평"
      ? `${areaBasis === "supply" ? "공급" : "전용"} ${round(size, 1)}평`
      : `전용 ${round(size, 1)}㎡`
  const property = signals(normalized, propertyRules)[0]
  const oneRoom = /원룸/.test(normalized)

  return {
    areaPyeong,
    areaBasis,
    areaLabel,
    roomCount: roomCountOption(normalized),
    styles: signals(
      normalized.replace(/(미드\s*센추리)\s*모던/g, "$1"),
      styleRules
    ),
    households: signals(normalized, householdRules),
    propertyType: property ?? (oneRoom ? ("원룸" as const) : null),
    space: signals(normalized, spaceRules)[0] ?? null,
    tokens: normalized.split(/\s+/).filter(Boolean),
  }
}

function propertyMatches(actual: PropertyType, requested: PropertyType | null) {
  return requested === actual || (requested === "원룸" && actual === "오피스텔")
}

function roomCountDistance(
  actual: RoomCountOption,
  requested: RoomCountOption | null
) {
  return requested
    ? Math.abs(Number.parseFloat(actual) - Number.parseFloat(requested))
    : 0
}

function planDistance(
  plan: PlanType,
  {
    areaPyeong,
    areaBasis,
    roomCount,
    propertyType,
  }: ReturnType<typeof parseStartPrompt>
) {
  const planArea =
    areaBasis === "supply"
      ? plan.supplySquareMeters
      : plan.exclusiveSquareMeters
  const areaDistance =
    areaPyeong === null
      ? 0
      : Math.abs(planArea - areaPyeong * squareMetersPerPyeong)
  const propertyPenalty =
    propertyType && !propertyMatches(plan.propertyType, propertyType) ? 35 : 0
  return (
    areaDistance +
    roomCountDistance(plan.roomCount, roomCount) * 12 +
    propertyPenalty
  )
}

function templateScore(
  template: DesignTemplate,
  parsed: ReturnType<typeof parseStartPrompt>
) {
  const styleMatches = parsed.styles.filter((style) =>
    template.styles.includes(style)
  ).length
  const householdMatches = parsed.households.filter((household) =>
    template.households.includes(household)
  ).length
  // Templates store exclusive area; supply area is roughly a third larger.
  const requestedExclusive =
    parsed.areaPyeong === null
      ? null
      : parsed.areaBasis === "supply"
        ? parsed.areaPyeong * 0.75
        : parsed.areaPyeong
  const areaPenalty =
    requestedExclusive === null
      ? 0
      : Math.min(Math.abs(template.areaPyeong - requestedExclusive) / 4, 3)
  return (
    (parsed.space === template.space ? 7 : 0) +
    (propertyMatches(template.propertyType, parsed.propertyType) ? 4 : 0) +
    styleMatches * 3 +
    householdMatches * 3 +
    (parsed.roomCount === template.roomCount ? 2 : 0) -
    areaPenalty
  )
}

export function recommendStart(parsed: ReturnType<typeof parseStartPrompt>) {
  const {
    areaPyeong,
    areaLabel,
    roomCount,
    propertyType,
    styles,
    households,
    space,
  } = parsed
  const hasSupportedProperty = planTypes.some((plan) =>
    propertyMatches(plan.propertyType, propertyType)
  )
  const planType =
    areaPyeong !== null || roomCount || hasSupportedProperty
      ? (planTypes.toSorted(
          (a, b) => planDistance(a, parsed) - planDistance(b, parsed)
        )[0] ?? null)
      : null
  const templates = designTemplates
    .toSorted(
      (a, b) =>
        templateScore(b, parsed) - templateScore(a, parsed) ||
        b.popularity - a.popularity ||
        b.publishedAt.localeCompare(a.publishedAt)
    )
    .slice(0, 3)
  const explanation: string[] = []
  if (planType) {
    const criteria = [
      areaLabel,
      roomCount ? `방 ${roomCount}` : null,
      propertyType,
    ].filter(Boolean)
    explanation.push(
      `${criteria.join(" · ")} → ${planType.code} 평면 (전용 ${planType.exclusiveSquareMeters}㎡)`
    )
  } else if (propertyType) {
    explanation.push(`${propertyType} 유형의 평면은 아직 준비 중이에요.`)
  }
  const preferences = [
    space,
    ...styles.filter((style) =>
      templates.some((template) => template.styles.includes(style))
    ),
    ...households.filter((household) =>
      templates.some((template) => template.households.includes(household))
    ),
  ].filter(Boolean)
  if (preferences.length)
    explanation.push(
      `${preferences.join(" · ")} 조건과 가까운 템플릿을 골랐어요.`
    )
  if (!explanation.length)
    explanation.push("인기순으로 시작하기 좋은 템플릿을 골랐어요.")
  return { planType, templates, explanation }
}
