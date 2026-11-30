import { catalog } from "./data"
import type { Furniture } from "./types"
import { catalogModelHeight } from "./photo-furniture-model"

// 종류마다 수동 입력에 사용할 기준 모델입니다.
const references = {
  소파: "sofa-cloud",
  테이블: "table-dining",
  의자: "chair-shell",
  침대: "bed-linen",
  수납: "storage-drawer",
  장식: "plant-olive",
  설비: "kitchen-fridge",
} as const

export function photoSizeReference(category: Furniture["category"]) {
  if (category === "기타") return null
  const id = references[category]
  const item = catalog.find((candidate) => candidate.id === id)
  if (!item) return null
  const height = catalogModelHeight(item)
  if (height === undefined) return null
  return {
    name: item.name,
    width: Math.round(item.width * 100),
    depth: Math.round(item.depth * 100),
    height: Math.round(height * 100),
  }
}
