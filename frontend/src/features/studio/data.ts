import starter from "../../../../docs/contracts/starter-home.json"
import { sampleRoom } from "./sample-room"
import { customFurnitureId, type Furniture, type Project } from "./types"
import { parseFurnitureCatalog } from "./furniture-catalog"
import catalogSource from "../../../../docs/contracts/furniture-catalog.json?raw"

export const catalog = parseFurnitureCatalog(JSON.parse(catalogSource))
const catalogById = new Map(catalog.map((entry) => [entry.id, entry]))

function sampleFurniture(
  id: string,
  catalogId: string,
  x: number,
  z: number,
  rotation = 0
): Furniture {
  const entry = catalogById.get(catalogId)
  if (!entry)
    throw new Error(`샘플 가구를 카탈로그에서 찾을 수 없습니다: ${catalogId}`)
  return {
    id,
    catalogId,
    x,
    z,
    rotation,
    name: entry.name,
    category: entry.category,
    color: entry.color,
  }
}

export const sampleProject: Project = {
  id: starter.id,
  name: starter.name,
  roomType: starter.roomType,
  dimensions: {
    width: sampleRoom.bounds.width,
    depth: sampleRoom.bounds.depth,
    height: sampleRoom.wallHeight,
  },
  room: sampleRoom,
  floorPlan: {
    fileName: "sample-floor-plan.pdf",
    size: 842000,
    status: "READY",
    progress: 100,
    uploadedAt: new Date().toISOString(),
  },
  furniture: starter.furniture.map(({ id, catalogId, x, z, rotation }) =>
    sampleFurniture(id, catalogId, x, z, rotation)
  ),
  updatedAt: new Date().toISOString(),
}

export const initialMessages = [
  {
    id: "welcome",
    role: "assistant" as const,
    text: "어떤 방을 만들고 싶나요? 원하는 분위기와 필요한 가구를 알려 주면 함께 배치해 볼게요.",
  },
]

export function floorCoveringOf(item: Pick<Furniture, "catalogId">) {
  return catalogById.get(item.catalogId)?.floorCovering
}

/** 가구가 바닥에서 차지하는 크기입니다. 직접 추가한 가구는 자기 크기를, 나머지는 카탈로그 크기를 씁니다. */
export function furnitureSize(
  item: Pick<Furniture, "catalogId" | "size">
): { width: number; depth: number; height?: number } | undefined {
  if (item.size) return item.size
  if (item.catalogId === customFurnitureId) return undefined
  const entry = catalogById.get(item.catalogId)
  return entry && { width: entry.width, depth: entry.depth }
}
