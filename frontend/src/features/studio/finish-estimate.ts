import {
  estimateSectionId,
  registerEstimateContributor,
  type EstimateLineInput,
} from "./estimate"
import { roomQuote, type Surface } from "./room-finishes"
import type { Project } from "./types"

const squareMeters = (value: number) => Math.round(value * 100) / 100

/** Rooms list the finishes someone chose; untouched rooms add nothing. */
export function finishEstimateLines(project: Project) {
  const model = project.room
  if (!model) return []
  return model.rooms.flatMap((room, index) => {
    const quote = roomQuote(model, room)
    const lines: (EstimateLineInput & { amount: number })[] = []
    const add = (
      surface: Surface,
      label: string,
      finish: { name: string; price: number },
      area: number
    ) => {
      if (!room[surface]) return
      const quantity = squareMeters(area)
      lines.push({
        id: `finish-${index}-${surface}`,
        sectionId: estimateSectionId(index),
        kind: "finish",
        name: `${room.name} ${label}`,
        spec: finish.name,
        quantity,
        unit: "㎡",
        unitPrice: finish.price,
        amount: Math.round(quantity * finish.price),
      })
    }
    add("floorFinish", "바닥", quote.floor, quote.floorArea)
    add("wallFinish", "벽", quote.wall, quote.wallArea)
    return lines
  })
}

registerEstimateContributor("room-finishes", finishEstimateLines)
