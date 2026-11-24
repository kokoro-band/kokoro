import { catalog } from "./data"
import { floorEntries, floorProject, isMultiFloor } from "./floors"
import { furniturePrice, roomForFurniture } from "./house-navigation"
import type { Project } from "./types"

/**
 * 견적서는 예제 카탈로그의 예시 가격으로 계산합니다. 실제 판매 가격이나 시공
 * 견적이 아니므로 화면과 내보낸 파일에 항상 "예시 가격 기준"을 함께 적습니다.
 */
export type EstimateLine = {
  id: string
  kind: "furniture" | "finish" | "other"
  name: string
  spec: string
  quantity: number
  unit: "개" | "㎡"
  unitPrice: number
  amount: number
}

export type EstimateSection = {
  id: string
  title: string
  lines: EstimateLine[]
  subtotal: number
  floorId?: string
}

/**
 * 다른 기능이 견적서에 더하는 줄입니다. `sectionId`가 방 구역
 * (`estimateSectionId(index)`)과 맞으면 그 방에 붙고, 없거나 모르는 구역이면
 * "공통" 구역에 모입니다. `amount`를 비우면 수량 × 단가를 반올림합니다.
 */
export type EstimateLineInput = Omit<EstimateLine, "amount"> & {
  amount?: number
  sectionId?: string
}

export type EstimateSectionInput = {
  id: string
  title: string
  lines: EstimateLineInput[]
}

export type EstimateContributor = (
  project: Project
) => EstimateLineInput[] | EstimateSectionInput[]

const contributors = new Map<string, EstimateContributor>()

/**
 * 견적서에 줄을 더할 기능을 등록합니다. 같은 id로 다시 등록하면 앞의 것을
 * 바꿉니다. 돌려받은 함수로 등록을 해제하며, 이미 다른 등록으로 바뀐 뒤라면
 * 아무것도 지우지 않습니다.
 */
export function registerEstimateContributor(
  id: string,
  contributor: EstimateContributor
) {
  contributors.set(id, contributor)
  return () => {
    if (contributors.get(id) === contributor) contributors.delete(id)
  }
}

export function estimateSectionId(roomIndex: number) {
  return roomIndex < 0 ? "outside" : `room-${roomIndex}`
}

const commonSectionId = "common"

export function vatOf(subtotal: number) {
  return Math.round(subtotal * 0.1)
}

function productSpec(catalogId: string) {
  const entry = catalog.find((item) => item.id === catalogId)
  return entry ? `${entry.width} × ${entry.depth} m` : ""
}

function toLine(input: EstimateLineInput) {
  return {
    id: input.id,
    kind: input.kind,
    name: input.name,
    spec: input.spec,
    quantity: input.quantity,
    unit: input.unit,
    unitPrice: input.unitPrice,
    amount: input.amount ?? Math.round(input.quantity * input.unitPrice),
  } satisfies EstimateLine
}

function contributions(project: Project) {
  return [...contributors.values()].flatMap((contributor) => {
    try {
      return [...contributor(project)]
    } catch (error) {
      // 한 기능의 오류로 견적서 전체가 비지 않게 그 기능의 줄만 뺍니다.
      console.error("견적 항목을 만들지 못했어요.", error)
      return []
    }
  })
}

function buildFloorEstimate(project: Project) {
  const rooms = project.room?.rooms ?? []
  const sections = new Map<string, { title: string; lines: EstimateLine[] }>()
  rooms.forEach((room, index) =>
    sections.set(estimateSectionId(index), { title: room.name, lines: [] })
  )
  sections.set(estimateSectionId(-1), { title: "방 밖", lines: [] })

  for (const item of project.furniture) {
    const sectionId = estimateSectionId(roomForFurniture(rooms, item))
    const lines = sections.get(sectionId)?.lines ?? []
    const id = `${sectionId}:${item.catalogId}`
    const existing = lines.find((line) => line.id === id)
    if (existing) {
      existing.quantity += 1
      existing.amount = existing.quantity * existing.unitPrice
      continue
    }
    const entry = catalog.find((candidate) => candidate.id === item.catalogId)
    const unitPrice = furniturePrice(item)
    lines.push({
      id,
      kind: "furniture",
      name: entry?.name ?? item.name,
      spec: productSpec(item.catalogId),
      quantity: 1,
      unit: "개",
      unitPrice,
      amount: unitPrice,
    })
  }

  const common: EstimateLine[] = []
  for (const contribution of contributions(project)) {
    if ("lines" in contribution) {
      const target = sections.get(contribution.id)
      const lines = contribution.lines.map(toLine)
      if (target) target.lines.push(...lines)
      else sections.set(contribution.id, { title: contribution.title, lines })
      continue
    }
    const target = contribution.sectionId
      ? sections.get(contribution.sectionId)
      : undefined
    ;(target?.lines ?? common).push(toLine(contribution))
  }
  if (common.length)
    sections.set(commonSectionId, { title: "공통", lines: common })

  const built = [...sections]
    .filter(([, section]) => section.lines.length > 0)
    .map(([id, section]) => ({
      id,
      ...section,
      subtotal: section.lines.reduce((sum, line) => sum + line.amount, 0),
    }))
  return built satisfies EstimateSection[]
}

export function buildEstimate(
  project: Project,
  options: { includeVat?: boolean; now?: Date } = {}
) {
  const floors = isMultiFloor(project)
    ? floorEntries(project).map((entry) => {
        const sections = buildFloorEstimate(floorProject(project, entry)).map(
          (section) => ({
            ...section,
            id: `${entry.floor.id}:${section.id}`,
            title: `${entry.floor.name} · ${section.title}`,
            floorId: entry.floor.id,
          })
        )
        return {
          id: entry.floor.id,
          name: entry.floor.name,
          sections,
          subtotal: sections.reduce(
            (sum, section) => sum + section.subtotal,
            0
          ),
        }
      })
    : []
  const built: EstimateSection[] = floors.length
    ? floors.flatMap((floor) => floor.sections)
    : buildFloorEstimate(project)
  const allLines = built.flatMap((section) => section.lines)
  const totalOf = (kind: EstimateLine["kind"]) =>
    allLines
      .filter((line) => line.kind === kind)
      .reduce((sum, line) => sum + line.amount, 0)
  const subtotal = built.reduce((sum, section) => sum + section.subtotal, 0)
  const includeVat = options.includeVat ?? false
  const vat = includeVat ? vatOf(subtotal) : 0

  return {
    sections: built,
    floors: floors.map(({ id, name, subtotal }) => ({ id, name, subtotal })),
    furnitureTotal: totalOf("furniture"),
    finishTotal: totalOf("finish"),
    otherTotal: totalOf("other"),
    subtotal,
    includeVat,
    vat,
    total: subtotal + vat,
    generatedAt: (options.now ?? new Date()).toISOString(),
  }
}

export type Estimate = ReturnType<typeof buildEstimate>
