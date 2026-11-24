import type { FinishItem } from "./types"

const patternTypes = ["planks", "tiles", "herringbone", "noise"] as const

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("마감재 규격은 객체여야 합니다.")
  }
  return value as Record<string, unknown>
}

function unitNumber(value: unknown) {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 1
  )
}

export function parseFinishCatalog(value: unknown) {
  const source = record(value)
  if (
    source.version !== 1 ||
    source.unit !== "m2" ||
    source.priceKind !== "example" ||
    source.currency !== "KRW" ||
    !Array.isArray(source.items) ||
    source.items.length === 0
  ) {
    throw new Error("지원하지 않는 마감재 규격 형식입니다.")
  }
  const ids = new Set<string>()
  return source.items.map((value) => {
    const item = record(value)
    const { id, name, description, kind, color, roughness, metalness, price } =
      item
    if (
      typeof id !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
      ids.has(id)
    ) {
      throw new Error("마감재 ID 형식과 중복 여부를 확인해 주세요.")
    }
    ids.add(id)
    if (
      typeof name !== "string" ||
      !name.trim() ||
      (description !== undefined &&
        (typeof description !== "string" || !description.trim())) ||
      (kind !== "floor" && kind !== "wall") ||
      typeof color !== "string" ||
      !/^#[0-9a-fA-F]{6}$/.test(color) ||
      typeof roughness !== "number" ||
      !unitNumber(roughness) ||
      typeof metalness !== "number" ||
      !unitNumber(metalness) ||
      typeof price !== "number" ||
      !Number.isSafeInteger(price) ||
      price < 0
    ) {
      throw new Error(`마감재 ${id}의 표시 정보가 올바르지 않습니다.`)
    }
    const entry = {
      id,
      name,
      kind,
      color,
      roughness,
      metalness,
      price,
      ...(description ? { description } : {}),
    } satisfies FinishItem
    if (item.pattern === undefined) return entry
    const pattern = record(item.pattern)
    const type = patternTypes.find((type) => type === pattern.type)
    const { scale } = pattern
    if (
      !type ||
      typeof scale !== "number" ||
      !Number.isFinite(scale) ||
      scale <= 0 ||
      scale > 20
    ) {
      throw new Error(`마감재 ${id}의 패턴이 올바르지 않습니다.`)
    }
    return { ...entry, pattern: { type, scale } }
  })
}
