import { catalog } from "./data"
import type { Furniture } from "./types"

// 기준 모델의 높이는 배포한 GLB와 같고 가로와 깊이는 카탈로그에서 읽습니다.
const references = {
  소파: ["sofa-cloud", 86],
  테이블: ["table-dining", 74],
  의자: ["chair-shell", 80],
  침대: ["bed-linen", 98],
  수납: ["storage-drawer", 88],
  장식: ["plant-olive", 122],
  설비: ["kitchen-fridge", 172],
} as const

export function photoSizeReference(category: Furniture["category"]) {
  if (category === "기타") return null
  const [id, height] = references[category]
  const item = catalog.find((candidate) => candidate.id === id)
  return (
    item && {
      name: item.name,
      width: Math.round(item.width * 100),
      depth: Math.round(item.depth * 100),
      height,
    }
  )
}
