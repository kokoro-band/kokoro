import { parseFinishCatalog } from "./finish-catalog"
import type { FinishKind } from "./types"
import finishSource from "../../../../docs/contracts/finish-catalog.json?raw"

export const finishCatalog = parseFinishCatalog(JSON.parse(finishSource))

const byId = new Map(finishCatalog.map((item) => [item.id, item]))

export function finishById(id: string | undefined) {
  return id === undefined ? undefined : byId.get(id)
}

export function finishOfKind(id: unknown, kind: FinishKind) {
  const item = typeof id === "string" ? byId.get(id) : undefined
  return item?.kind === kind ? item : undefined
}
