import { catalog } from "@/features/studio/data"
import { furniturePrice, roomCenter } from "@/features/studio/house-navigation"
import type { Furniture, Project } from "@/features/studio/types"
import { formatArea, planTypeById, planTypeRoom } from "./plan-types"
import type {
  DesignTemplate,
  TemplateFilters,
  TemplateSort,
  TemplateSpace,
} from "./types"

type Placement = [
  room: string,
  catalogId: string,
  offsetX: number,
  offsetZ: number,
  rotation?: number,
]

type TemplateSeed = Omit<
  DesignTemplate,
  "room" | "furniture" | "areaPyeong" | "roomCount" | "propertyType"
> & {
  planId: string
  propertyType?: DesignTemplate["propertyType"]
  placements: Placement[]
}

function createTemplate({
  planId,
  placements,
  propertyType,
  ...details
}: TemplateSeed) {
  const plan = planTypeById(planId)
  if (!plan) throw new Error(`평면 유형을 찾을 수 없어요. (${planId})`)
  const room = planTypeRoom(plan, {
    variant: "expanded",
    mirrorX: false,
    mirrorZ: false,
  })
  if (details.space === "서재" || details.space === "아이방") {
    const bedroom = room.rooms.find(({ name }) => name === "방2")
    if (bedroom) bedroom.name = details.space
  }

  const furniture = placements.map(
    ([label, catalogId, offsetX, offsetZ, rotation = 0], index) => {
      const target = room.rooms.find(({ name }) => name === label)
      const item = catalog.find(({ id }) => id === catalogId)
      if (!target || !item)
        throw new Error(
          `템플릿 배치를 확인해 주세요. (${details.id}, ${label}, ${catalogId})`
        )
      const [x, z] = roomCenter(target)
      return {
        id: `${details.id}-${index + 1}`,
        catalogId,
        name: item.name,
        category: item.category,
        x: x + offsetX,
        z: z + offsetZ,
        rotation,
        color: item.color,
      } satisfies Furniture
    }
  )

  return {
    ...details,
    room,
    furniture,
    propertyType: propertyType ?? plan.propertyType,
    roomCount: plan.roomCount,
    areaPyeong: formatArea(plan.exclusiveSquareMeters).pyeong,
  }
}

const seeds: TemplateSeed[] = [
  {
    id: "sunlit-minimal-living",
    title: "햇살 드는 미니멀 거실",
    summary: "창가를 비우고 낮은 소파와 둥근 테이블을 들였어요.",
    space: "거실",
    styles: ["미니멀", "모던"],
    households: ["신혼부부"],
    planId: "apartment-84a",
    placements: [
      ["거실", "sofa-cloud", 0, 0.95],
      ["거실", "table-white", 0, -0.28],
      ["거실", "plant-olive", 1.48, 0.9],
    ],
    popularity: 98,
    publishedAt: "2026-10-22",
  },
  {
    id: "green-retro-living",
    title: "초록 소파가 있는 오후",
    summary: "초록 소파 앞에 나무 테이블을 두고, 저녁엔 플로어 램프를 켜요.",
    space: "거실",
    styles: ["빈티지", "미드센추리모던"],
    households: ["싱글라이프", "신혼부부"],
    planId: "apartment-59b",
    placements: [
      ["거실", "sofa-moss", 0, 0.9],
      ["거실", "table-oak", -0.1, -0.3],
      ["거실", "lamp-arc", -1.45, 0.9],
    ],
    popularity: 85,
    publishedAt: "2026-10-12",
  },
  {
    id: "oak-living-dining",
    title: "식탁에서 거실까지 이어지는 집",
    summary:
      "주방의 오크 식탁과 거실의 패브릭 소파로 매일 쓰는 자리를 나눴어요.",
    space: "거실&다이닝",
    styles: ["내추럴", "모던"],
    households: ["미취학 자녀가 있는 집", "신혼부부"],
    planId: "apartment-74a",
    placements: [
      ["거실", "sofa-cloud", 0, 0.9],
      ["거실", "plant-olive", 1.42, 0.65],
      ["주방", "table-oak", 0, -0.35],
      ["주방", "chair-sand", -1.05, -0.35, 90],
    ],
    popularity: 92,
    publishedAt: "2026-10-16",
  },
  {
    id: "bedroom-reading-corner",
    title: "잠들기 전 책 한 권",
    summary: "안방 창가에 패브릭 의자와 작은 조명을 두었어요.",
    space: "침실",
    styles: ["클래식 & 앤틱", "내추럴"],
    households: ["부모님과 함께 사는 집", "신혼부부"],
    planId: "apartment-84b",
    placements: [
      ["안방", "chair-sand", -0.72, 0.75, 20],
      ["안방", "lamp-arc", -1.35, 1.46],
    ],
    popularity: 76,
    publishedAt: "2026-10-08",
  },
  {
    id: "quiet-villa-bedroom",
    title: "작은방에 두는 저녁 조명",
    summary: "작은방 한쪽에 의자와 램프를 놓아 하루를 정리할 자리를 만들어요.",
    space: "침실",
    styles: ["한국&아시아", "미니멀"],
    households: ["싱글라이프", "부모님과 함께 사는 집"],
    planId: "villa-two-room",
    placements: [
      ["방2", "chair-shell", 0.4, 0.35, 330],
      ["방2", "lamp-arc", 0.83, -0.65],
    ],
    popularity: 69,
    publishedAt: "2026-09-19",
  },
  {
    id: "studio-for-one",
    title: "혼자 사는 창가 원룸",
    summary:
      "창가에 소파를 두고 맞은편의 작은 원형 테이블은 식사와 일에 함께 써요.",
    space: "원룸",
    styles: ["모던", "미니멀"],
    households: ["싱글라이프"],
    planId: "officetel-studio",
    placements: [
      ["거실", "sofa-cloud", -0.55, 0.85],
      ["거실", "table-white", -0.55, -0.55],
      ["거실", "chair-shell", 0.43, -0.55, 270],
    ],
    popularity: 94,
    publishedAt: "2026-10-20",
  },
  {
    id: "plants-by-the-window",
    title: "화분을 들인 원룸",
    summary:
      "초록 소파 옆에 올리브 화분을 두고, 들어오는 길은 넉넉히 비웠어요.",
    space: "원룸",
    styles: ["보헤미안", "내추럴"],
    households: ["싱글라이프"],
    planId: "officetel-studio",
    propertyType: "원룸",
    placements: [
      ["거실", "sofa-moss", 0.15, 0.95],
      ["거실", "plant-olive", 1.55, 0.9],
      ["거실", "lamp-arc", -1.26, 0.99],
    ],
    popularity: 85,
    publishedAt: "2026-10-24",
  },
  {
    id: "oak-home-office",
    title: "작은방을 나만의 서재로",
    summary: "나무 책상 아래로 의자를 밀어 넣을 수 있게 앞쪽을 비워 두었어요.",
    space: "서재",
    styles: ["내추럴", "미드센추리모던"],
    households: ["싱글라이프", "신혼부부"],
    planId: "apartment-59a",
    placements: [
      ["서재", "table-oak", 0, 0.66],
      ["서재", "chair-shell", 0, -0.21],
      ["서재", "lamp-arc", -0.97, 0.76],
    ],
    popularity: 87,
    publishedAt: "2026-10-19",
  },
  {
    id: "playroom-table",
    title: "놀이 공간을 남겨 둔 아이방",
    summary: "놀이가 끝나면 한쪽 작은 테이블에 앉아 그림을 그려요.",
    space: "아이방",
    styles: ["모던", "내추럴"],
    households: ["미취학 자녀가 있는 집"],
    planId: "apartment-84a",
    placements: [
      ["아이방", "table-white", 0.45, 0.79],
      ["아이방", "chair-sand", 0.45, -0.18],
    ],
    popularity: 90,
    publishedAt: "2026-10-23",
  },
  {
    id: "round-table-for-two",
    title: "둘이 마주 앉는 둥근 식탁",
    summary: "원형 식탁 양쪽에 의자를 두고 밥 먹을 때 서로 마주 보게 했어요.",
    space: "다이닝",
    styles: ["미니멀", "클래식 & 앤틱"],
    households: ["신혼부부"],
    planId: "villa-two-room",
    placements: [
      ["주방", "table-white", 0, -0.5],
      ["주방", "chair-sand", -0.95, -0.79, 90],
      ["주방", "chair-shell", 0.95, -0.79, 270],
    ],
    popularity: 82,
    publishedAt: "2026-10-10",
  },
  {
    id: "family-house",
    title: "가족이 모이는 넉넉한 집",
    summary:
      "거실, 식탁, 안방에 앉을 자리를 나눠 각자 쉬다가도 다시 모일 수 있어요.",
    space: "집 전체",
    styles: ["럭셔리", "클래식 & 앤틱"],
    households: ["부모님과 함께 사는 집", "미취학 자녀가 있는 집"],
    planId: "apartment-114a",
    propertyType: "단독주택",
    placements: [
      ["거실", "sofa-moss", 0, 1],
      ["거실", "table-white", 0, -0.32],
      ["거실", "plant-olive", 1.45, 0.9],
      ["주방", "table-oak", 0, -0.37],
      ["주방", "chair-sand", -1.03, -0.37, 90],
      ["안방", "chair-sand", -0.57, 0.86, 25],
      ["안방", "lamp-arc", -1.22, 1.6],
    ],
    popularity: 88,
    publishedAt: "2026-09-30",
  },
  {
    id: "soft-wood-house",
    title: "나무색으로 맞춘 첫 집",
    summary: "거실엔 소파와 낮은 테이블, 방 하나엔 작업용 가구를 들였어요.",
    space: "집 전체",
    styles: ["내추럴", "한국&아시아"],
    households: ["신혼부부", "싱글라이프"],
    planId: "apartment-49a",
    placements: [
      ["거실", "sofa-cloud", 0, 0.91],
      ["거실", "table-oak", 0, -0.25],
      ["방2", "table-white", 0, 0.66],
      ["방2", "chair-shell", 0, -0.3],
    ],
    popularity: 81,
    publishedAt: "2026-10-05",
  },
]

export const designTemplates: DesignTemplate[] = seeds.map(createTemplate)

export function templateById(id: string) {
  return designTemplates.find((template) => template.id === id)
}

export function templateBudget(template: DesignTemplate) {
  return template.furniture.reduce((sum, item) => sum + furniturePrice(item), 0)
}

type TemplateSearch = {
  query: string
  filters: TemplateFilters
  space: TemplateSpace | "전체"
  sort: TemplateSort
}

function matches<T>(selected: readonly T[], values: readonly T[]) {
  return (
    selected.length === 0 || selected.some((entry) => values.includes(entry))
  )
}

const byPopularity = (a: DesignTemplate, b: DesignTemplate) =>
  b.popularity - a.popularity
const byNewest = (a: DesignTemplate, b: DesignTemplate) =>
  Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
const templateSorting = {
  recommended: (a, b) => byPopularity(a, b) || byNewest(a, b),
  newest: byNewest,
  popular: byPopularity,
  "budget-asc": (a, b) => templateBudget(a) - templateBudget(b),
} satisfies Record<
  TemplateSort,
  (a: DesignTemplate, b: DesignTemplate) => number
>

export function searchTemplates(
  templates: readonly DesignTemplate[],
  { query, filters, space, sort }: TemplateSearch
) {
  const tokens = query
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  return templates
    .filter((template) => {
      const text = [
        template.title,
        template.summary,
        template.space,
        ...template.styles,
        ...template.households,
        template.propertyType,
      ]
        .join(" ")
        .normalize("NFKC")
        .toLowerCase()
      return (
        (space === "전체" || space === template.space) &&
        matches(filters.styles, template.styles) &&
        matches(filters.households, template.households) &&
        matches(filters.propertyTypes, [template.propertyType]) &&
        matches(filters.roomCounts, [template.roomCount]) &&
        tokens.every((token) => text.includes(token))
      )
    })
    .sort(templateSorting[sort])
}

export function templateToProject(
  template: DesignTemplate,
  { id, name }: { id: string; name: string }
) {
  const room = structuredClone(template.room)
  return {
    id,
    name,
    roomType: template.propertyType,
    dimensions: { ...room.bounds, height: room.wallHeight },
    room,
    floorPlan: {
      fileName: "",
      size: 0,
      status: "EMPTY",
      progress: 0,
      uploadedAt: null,
    },
    furniture: template.furniture.map((item) => ({
      ...item,
      id: crypto.randomUUID(),
    })),
    updatedAt: new Date().toISOString(),
  } satisfies Project
}
