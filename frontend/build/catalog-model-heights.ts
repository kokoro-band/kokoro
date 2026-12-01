/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs"
import { Box3, Matrix4, Quaternion, Vector3 } from "three"
import type { CatalogItem } from "../src/features/studio/types"

type GlbScene = {
  scene?: number
  scenes: { nodes: number[] }[]
  nodes: {
    mesh?: number
    children?: number[]
    matrix?: number[]
    translation?: number[]
    rotation?: number[]
    scale?: number[]
  }[]
  meshes: { primitives: { attributes: { POSITION: number } }[] }[]
  accessors: { min: number[]; max: number[] }[]
}

// Read only the GLB metadata. No textures or vertex buffers are decoded for matching.
function modelHeight(file: URL) {
  const bytes = readFileSync(file)
  const json: GlbScene = JSON.parse(
    bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))
  )
  const bounds = new Box3()
  function visit(index: number, parent: Matrix4) {
    const node = json.nodes[index]
    const local = new Matrix4()
    if (node.matrix) local.fromArray(node.matrix)
    else
      local.compose(
        new Vector3().fromArray(node.translation ?? [0, 0, 0]),
        new Quaternion().fromArray(node.rotation ?? [0, 0, 0, 1]),
        new Vector3().fromArray(node.scale ?? [1, 1, 1])
      )
    const world = local.premultiply(parent)
    if (node.mesh !== undefined) {
      for (const { attributes } of json.meshes[node.mesh].primitives) {
        const { min, max } = json.accessors[attributes.POSITION]
        bounds.union(
          new Box3(
            new Vector3().fromArray(min),
            new Vector3().fromArray(max)
          ).applyMatrix4(world)
        )
      }
    }
    node.children?.forEach((child) => visit(child, world))
  }
  json.scenes[json.scene ?? 0].nodes.forEach((node) =>
    visit(node, new Matrix4())
  )
  return bounds.max.y - bounds.min.y
}

export function catalogModelHeights(catalog: CatalogItem[], publicRoot: URL) {
  const result: Record<string, number> = {}
  for (const item of catalog) {
    if (!item.modelUrl) continue
    const file = new URL(item.modelUrl.slice(1), publicRoot)
    if (existsSync(file)) {
      const height = modelHeight(file)
      if (Number.isFinite(height) && height > 0) result[item.id] = height
    }
  }
  return result
}
