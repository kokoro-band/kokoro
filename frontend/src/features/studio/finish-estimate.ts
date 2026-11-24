import {
  estimateSectionId,
  registerEstimateContributor,
  type EstimateLineInput,
} from "./estimate"
import { finishOfKind } from "./finish-data"
import { roomArea } from "./house-navigation"
import { roomWallArea } from "./room-finishes"
import type { Project } from "./types"

const squareMeters = (value: number) => Math.round(value * 100) / 100

export function finishEstimateLines(project: Project) {
  const model = project.room
  if (!model) return []
  return model.rooms.flatMap((room, index) => {
    const lines: (EstimateLineInput & { amount: number })[] = []
    const add = (
      kind: "floor" | "wall",
      label: string,
      measure: () => number
    ) => {
      const item = finishOfKind(room.finish?.[kind], kind)
      if (!item) return
      const quantity = squareMeters(measure())
      lines.push({
        id: `finish-${index}-${kind}`,
        sectionId: estimateSectionId(index),
        kind: "finish",
        name: `${room.name} ${label}`,
        spec: item.name,
        quantity,
        unit: "㎡",
        unitPrice: item.price,
        amount: Math.round(quantity * item.price),
      })
    }
    add("floor", "바닥", () => roomArea(room))
    add("wall", "벽", () => roomWallArea(model, index))
    return lines
  })
}

registerEstimateContributor("room-finishes", finishEstimateLines)
