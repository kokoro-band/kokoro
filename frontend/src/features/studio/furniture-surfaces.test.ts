/// <reference types="node" />
import { readFileSync } from "node:fs"
import { Texture } from "three"
import type { GLTFParser } from "three/addons/loaders/GLTFLoader.js"
import { catalog } from "./data"
import { sharedFurnitureSurfaces } from "./furniture-surface-textures"
import { expect, it, vi } from "vite-plus/test"

type Material = {
  name: string
  pbrMetallicRoughness: {
    baseColorTexture?: { index: number }
    baseColorFactor?: number[]
  }
  normalTexture?: { index: number }
}
function model(id: string) {
  const bytes = readFileSync(
    new URL(`../../../public/models/${id}.glb`, import.meta.url)
  )
  return JSON.parse(
    bytes.toString("utf8", 20, 20 + bytes.readUInt32LE(12))
  ) as {
    images?: { uri: string }[]
    textures?: { source: number }[]
    materials: Material[]
    meshes: {
      primitives: { material: number; attributes: Record<string, number> }[]
    }[]
  }
}
it.each([
  ["sofa-cloud", "Oat linen", "linen"],
  ["rug-stripe", "Rug field", "linen"],
  ["rug-round", "Braided sage field", "linen"],
  ["sofa-reading", "Brick bouclé", "linen"],
  ["bed-linen", "Washed linen", "linen"],
  ["table-oak", "Warm oak", "wood"],
  ["chair-bench", "Waxed oak", "wood"],
  ["chair-bench", "Forest upholstery", "linen"],
])(
  "shows %s %s with shared repeatable fabric or grain in a standard glTF viewer",
  (id, name, kind) => {
    const gltf = model(id),
      i = gltf.materials.findIndex((m) => m.name === name)
    const surface = gltf.materials[i]
    expect(surface.pbrMetallicRoughness.baseColorTexture).toBeDefined()
    expect(surface.normalTexture).toBeDefined()
    const url = (index: number) =>
      gltf.images![gltf.textures![index].source].uri
    expect(url(surface.pbrMetallicRoughness.baseColorTexture!.index)).toBe(
      `surfaces/${kind}-tone.png`
    )
    expect(url(surface.normalTexture!.index)).toBe(
      `surfaces/${kind}-normal.png`
    )
    expect(surface.pbrMetallicRoughness.baseColorFactor).toHaveLength(4)
    for (const geometry of gltf.meshes
      .flatMap((m) => m.primitives)
      .filter((p) => p.material === i))
      expect(geometry.attributes.TEXCOORD_0).toBeDefined()
  }
)
it.each([
  ["table-island", "Honed limestone counter"],
  ["table-writing", "Graphite steel"],
  ["lamp-arc", "Brushed bronze"],
  ["ikea-19240788", "Knisa light beige"],
])("keeps %s %s original material untouched", (id, name) => {
  const material = model(id).materials.find((m) => m.name === name)
  expect(material, name).toBeDefined()
  expect(material!.pbrMetallicRoughness.baseColorTexture).toBeUndefined()
  expect(material!.normalTexture).toBeUndefined()
})

it("shares a GPU texture across different GLBs and retries when the image was unavailable", async () => {
  const shared = sharedFurnitureSurfaces()
  const loadTexture = vi
    .fn()
    .mockResolvedValueOnce(null)
    .mockResolvedValue(new Texture())
  const parser = (uri: string) =>
    shared({
      json: { images: [{ uri }], textures: [{ source: 0 }] },
      options: { path: "/demo/models/" },
      loadTexture,
    } as unknown as GLTFParser)
  expect(parser("manufacturer/oak.png").loadTexture!(0)).toBeNull()
  const first = parser("surfaces/wood-tone.png")
  expect(await first.loadTexture!(0)).toBeNull()
  const requests = [first, parser("surfaces/wood-tone.png")].map((p) =>
    p.loadTexture!(0)
  )
  expect(await requests[0]).toBe(await requests[1])
  expect(loadTexture).toHaveBeenCalledTimes(2)
})

it("ships the four reusable 128px tiles referenced by the original furniture", () => {
  const files = new Set(
    catalog.flatMap(
      (item) => model(item.id).images?.map((image) => image.uri) ?? []
    )
  )
  expect([...files].sort()).toEqual([
    "surfaces/linen-normal.png",
    "surfaces/linen-tone.png",
    "surfaces/wood-normal.png",
    "surfaces/wood-tone.png",
  ])
  for (const uri of files) {
    const bytes = readFileSync(
      new URL(`../../../public/models/${uri}`, import.meta.url)
    )
    expect(bytes.toString("ascii", 1, 4)).toBe("PNG")
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([128, 128])
  }
})
