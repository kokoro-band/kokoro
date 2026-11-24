import { planTypeRoom } from "@/features/home/plan-types"
import { parseStartPrompt, recommendStart } from "@/features/home/start-prompt"
import { templateBudget, templateToProject } from "@/features/home/templates"
import type {
  Household,
  InteriorStyle,
  TemplateSpace,
} from "@/features/home/types"
import { finishById } from "@/features/studio/finish-data"
import { finishEstimateLines } from "@/features/studio/finish-estimate"
import { formatPrice } from "@/features/studio/format"
import { roomArea } from "@/features/studio/house-navigation"

export const budgetRanges = [
  { id: "under-10", label: "1천만 원 이하", min: 0, max: 10_000_000 },
  { id: "10-30", label: "1천만~3천만 원", min: 10_000_000, max: 30_000_000 },
  { id: "30-50", label: "3천만~5천만 원", min: 30_000_000, max: 50_000_000 },
  {
    id: "over-50",
    label: "5천만 원 이상",
    min: 50_000_000,
    max: Number.POSITIVE_INFINITY,
  },
] as const
export type BudgetRangeId = (typeof budgetRanges)[number]["id"]

export type Brief = {
  household: Household | null
  space: TemplateSpace | null
  style: InteriorStyle | null
  budget: BudgetRangeId | null
  /** Supply area in pyeong, as listings quote it. */
  areaPyeong: number | null
  note: string
}

export const emptyBrief: Brief = {
  household: null,
  space: null,
  style: null,
  budget: null,
  areaPyeong: null,
  note: "",
}

export const stylePalettes: Record<
  InteriorStyle,
  { floor: string; wall: string }
> = {
  모던: { floor: "gray-porcelain", wall: "warmgray-paint" },
  미니멀: { floor: "oak-plank", wall: "white-paint" },
  내추럴: { floor: "oak-plank", wall: "linen-wallpaper" },
  빈티지: { floor: "oak-herringbone", wall: "sage-paint" },
  "클래식 & 앤틱": { floor: "walnut-plank", wall: "ivory-silk-wallpaper" },
  미드센추리모던: { floor: "walnut-plank", wall: "sage-paint" },
  보헤미안: { floor: "oak-herringbone", wall: "linen-wallpaper" },
  럭셔리: { floor: "white-marble", wall: "ivory-silk-wallpaper" },
  "한국&아시아": { floor: "oak-plank", wall: "wood-panel" },
}
const defaultPalette = { floor: "oak-plank", wall: "white-paint" }

function finishOf(id: string) {
  const item = finishById(id)
  if (!item) throw new Error(`마감재 ${id}를 찾을 수 없어요.`)
  return item
}

function withFirst<T>(first: T | null, rest: T[]) {
  return first === null
    ? rest
    : [first, ...rest.filter((entry) => entry !== first)]
}

function roundBand(value: number) {
  return Math.round(value / 100_000) * 100_000
}

export function recommendFromBrief(brief: Brief) {
  const typed = parseStartPrompt(brief.note)
  const area =
    brief.areaPyeong !== null && brief.areaPyeong > 0 ? brief.areaPyeong : null
  const parsed = {
    ...typed,
    styles: withFirst(brief.style, typed.styles),
    households: withFirst(brief.household, typed.households),
    space: brief.space ?? typed.space,
    ...(area === null
      ? {}
      : {
          areaPyeong: area,
          areaBasis: "supply" as const,
          areaLabel: `공급 ${area}평`,
        }),
  }
  const { planType, templates, explanation } = recommendStart(parsed)
  const style = parsed.styles[0] ?? null
  const paletteIds = style ? stylePalettes[style] : defaultPalette
  const palette = {
    floor: finishOf(paletteIds.floor),
    wall: finishOf(paletteIds.wall),
  }

  const top = templates[0]
  const base = templateToProject(top, { id: "brief", name: "" })
  const room = planType
    ? planTypeRoom(planType, {
        variant: "expanded",
        mirrorX: false,
        mirrorZ: false,
      })
    : base.room
  const finished = {
    ...base,
    room: {
      ...room,
      rooms: room.rooms.map((entry) => ({
        ...entry,
        finish: { floor: palette.floor.id, wall: palette.wall.id },
      })),
    },
  }
  const furniture = templateBudget(top)
  const finish = finishEstimateLines(finished).reduce(
    (sum, line) => sum + line.amount,
    0
  )
  const total = furniture + finish
  const floorArea = Math.round(
    finished.room.rooms.reduce((sum, entry) => sum + roomArea(entry), 0)
  )
  const budget = {
    furniture,
    finish,
    total,
    low: roundBand(total * 0.85),
    high: roundBand(total * 1.15),
    floorArea,
  }

  const reasons = [...explanation]
  reasons.push(
    `${style ?? "기본"} 스타일에 맞춰 바닥은 ${palette.floor.name}, 벽은 ${palette.wall.name}을 골랐어요.`
  )
  reasons.push(
    `‘${top.title}’ 가구 예시 가격 ${formatPrice(furniture)}과 마감재 예시 가격 ${formatPrice(finish)}(바닥 ${floorArea}㎡ 기준)을 더했어요.`
  )
  const range = budgetRanges.find((entry) => entry.id === brief.budget)
  if (range) {
    if (budget.low > range.max)
      reasons.push(
        `선택한 예산(${range.label})을 넘어요. 마감재를 바꾸거나 가구를 줄여 보세요.`
      )
    else if (budget.high < range.min)
      reasons.push(`선택한 예산(${range.label})보다 여유가 있어요.`)
    else reasons.push(`선택한 예산(${range.label}) 안에 들어요.`)
  }

  const signals = [
    parsed.areaLabel,
    parsed.roomCount ? `방 ${parsed.roomCount}` : null,
    parsed.propertyType,
    ...parsed.households,
    ...parsed.styles,
    parsed.space,
  ].filter((entry) => entry !== null)

  return {
    style,
    signals,
    planType,
    templates,
    palette,
    budget,
    reasons,
  }
}

export type BriefRecommendation = ReturnType<typeof recommendFromBrief>
