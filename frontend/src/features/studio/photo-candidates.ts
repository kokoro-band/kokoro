import { boxFromDrag, type PhotoBox } from "./photo-measure"
import type { Furniture } from "./types"

export type PhotoCandidate = {
  label: string
  category: Furniture["category"]
  box: PhotoBox
}

type Detection = {
  label: string
  score: number
  box: { xmin: number; ymin: number; xmax: number; ymax: number }
}

const labels: ReadonlyMap<string, readonly [string, Furniture["category"]]> =
  new Map([
    ["chair", ["의자", "의자"]],
    ["bench", ["벤치", "의자"]],
    ["couch", ["소파", "소파"]],
    ["sofa", ["소파", "소파"]],
    ["bed", ["침대", "침대"]],
    ["dining table", ["테이블", "테이블"]],
    ["potted plant", ["화분", "장식"]],
    ["vase", ["화병", "장식"]],
    ["toilet", ["변기", "설비"]],
    ["sink", ["세면대 또는 싱크대", "설비"]],
    ["refrigerator", ["냉장고", "설비"]],
    ["oven", ["오븐", "설비"]],
    ["microwave", ["전자레인지", "설비"]],
    ["tv", ["TV", "설비"]],
  ])

export const candidateThreshold = 0.65

const area = (box: PhotoBox) => (box[2] - box[0]) * (box[3] - box[1])

function sameObject(a: PhotoBox, b: PhotoBox) {
  const width = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]))
  const height = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))
  const intersection = width * height
  return intersection / (area(a) + area(b) - intersection) > 0.45
}

export function furnitureCandidates(detections: Detection[]): PhotoCandidate[] {
  const candidates: { item: PhotoCandidate; prominence: number }[] = []
  const confident = detections.filter(
    (row) => Number.isFinite(row.score) && row.score >= candidateThreshold
  )
  for (const {
    label,
    score,
    box: { xmin, ymin, xmax, ymax },
  } of confident.sort((a, b) => b.score - a.score)) {
    const mapped = labels.get(label)
    if (
      !mapped ||
      ![xmin, ymin, xmax, ymax].every(Number.isFinite) ||
      xmax <= xmin ||
      ymax <= ymin
    )
      continue
    const box = boxFromDrag([xmin, ymin], [xmax, ymax], {
      left: 0,
      top: 0,
      width: 1,
      height: 1,
    })
    if (
      !box ||
      candidates.some(
        ({ item }) => item.label === mapped[0] && sameObject(box, item.box)
      )
    )
      continue
    candidates.push({
      item: { label: mapped[0], category: mapped[1], box },
      prominence: score * Math.sqrt(area(box)),
    })
  }
  return candidates
    .sort((a, b) => b.prominence - a.prominence)
    .slice(0, 6)
    .map(({ item }) => item)
}
