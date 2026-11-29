import { finishCatalog, type Surface } from "./room-finishes"

export type ApplyFinish = (index: number, surface: Surface, id: string) => void
const types = new Map<string, { surface: Surface; id: string; name: string }>()
for (const surface of ["floorFinish", "wallFinish"] as const) {
  for (const [id, finish] of Object.entries(finishCatalog[surface])) {
    types.set(finishType(surface, id), { surface, id, name: finish.name })
  }
}

function finishType(surface: Surface, id: string) {
  return `application/x-kokoro-${surface.toLowerCase()}-${id}`
}

export function startFinishDrag(
  transfer: DataTransfer,
  surface: Surface,
  id: string
) {
  transfer.effectAllowed = "copy"
  transfer.setData(finishType(surface, id), id)
}

export function draggedFinish(transfer: DataTransfer, dropping: boolean) {
  for (const type of transfer.types) {
    const finish = types.get(type)
    if (finish && (!dropping || transfer.getData(type) === finish.id))
      return finish
  }
}
