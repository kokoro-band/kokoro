/// <reference types="node" />
import { readFileSync } from "node:fs"
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { catalog } from "./data"
import { makeFallbackModel } from "./furniture-fallback"
import { upgradeFurnitureModel } from "./furniture-models"
import type { CatalogItem } from "./types"

function fallback(item: CatalogItem) {
  return makeFallbackModel(
    { ...item, id: "placed-1", catalogId: item.id, x: 2, z: 2, rotation: 0 },
    item
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const modelHeights: Record<string, number> = {
  "sofa-cloud": 0.86,
  "sofa-moss": 0.78,
  "table-oak": 0.46,
  "table-white": 0.52,
  "chair-shell": 0.8,
  "chair-sand": 0.88,
  "plant-olive": 1.22,
  "lamp-arc": 1.68,
  "bed-linen": 0.98,
  "bed-day": 0.78,
  "storage-reed": 0.82,
  "storage-open": 1.62,
  "storage-drawer": 0.88,
  "storage-media": 0.48,
  "table-dining": 0.74,
  "table-writing": 0.75,
  "table-side": 0.43,
  "chair-bench": 0.46,
  "chair-stool": 0.55,
  "sofa-reading": 0.85,
  "table-island": 0.9,
  "storage-cart": 0.86,
  "storage-linen": 1.75,
  "storage-vanity": 1.01,
}

it("publishes the complete furniture collection", () => {
  expect(catalog.map((item) => item.id).sort()).toEqual(
    Object.keys(modelHeights).sort()
  )
})

it.each(catalog)(
  "publishes a normalized $id model and matching thumbnail",
  async (item) => {
    const model = readFileSync(
      new URL(`../../../public${item.modelUrl}`, import.meta.url)
    )
    const { scene } = await new GLTFLoader().parseAsync(
      Uint8Array.from(model).buffer,
      ""
    )
    const bounds = new THREE.Box3().setFromObject(scene)
    const size = bounds.getSize(new THREE.Vector3())
    const center = bounds.getCenter(new THREE.Vector3())
    expect(size.x).toBeCloseTo(item.width, 3)
    expect(size.z).toBeCloseTo(item.depth, 3)
    expect(size.y).toBeCloseTo(modelHeights[item.id], 3)
    expect(bounds.min.y).toBeCloseTo(0, 3)
    expect(center.x).toBeCloseTo(0, 3)
    expect(center.z).toBeCloseTo(0, 3)
    const thumb = readFileSync(
      new URL(
        `../../../public/models/thumbnails/${item.id}.webp`,
        import.meta.url
      )
    )
    expect(thumb.subarray(8, 12).toString()).toBe("WEBP")
  }
)

describe("editable model fallback", () => {
  it.each(catalog)(
    "matches $id loaded bounds to the collision footprint",
    async (item) => {
      vi.spyOn(GLTFLoader.prototype, "load").mockImplementation(
        (_url, onLoad) => {
          const scene = new THREE.Group()
          const mesh = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 1))
          mesh.position.set(2, 4, -3)
          scene.add(mesh)
          queueMicrotask(() =>
            onLoad({ scene } as Parameters<typeof onLoad>[0])
          )
        }
      )
      const group = new THREE.Group()
      group.add(fallback(item))
      expect(
        await upgradeFurnitureModel(group, item, () => true, vi.fn(), vi.fn())
      ).toBe(true)
      const bounds = new THREE.Box3().setFromObject(group)
      const size = bounds.getSize(new THREE.Vector3())
      const center = bounds.getCenter(new THREE.Vector3())
      expect(size.x).toBeCloseTo(item.width, 6)
      expect(size.z).toBeCloseTo(item.depth, 6)
      expect(bounds.min.y).toBeCloseTo(0, 6)
      expect(center.x).toBeCloseTo(0, 6)
      expect(center.z).toBeCloseTo(0, 6)
    }
  )

  it.each(["/", "/kokoro/"])(
    "loads catalog models under the %s deployment base",
    async (base) => {
      vi.stubEnv("BASE_URL", base)
      const load = vi
        .spyOn(GLTFLoader.prototype, "load")
        .mockImplementation((_url, onLoad) => {
          const scene = new THREE.Group()
          scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)))
          queueMicrotask(() =>
            onLoad({ scene } as Parameters<typeof onLoad>[0])
          )
        })
      const item = { ...catalog[0], modelUrl: "/models/base-contract.glb" }
      const group = new THREE.Group()
      expect(
        await upgradeFurnitureModel(group, item, () => true, vi.fn(), vi.fn())
      ).toBe(true)
      expect(load.mock.calls[0]?.[0]).toBe(base + "models/base-contract.glb")
    }
  )

  it.each(catalog)("keeps $id within its exact catalog footprint", (item) => {
    const size = new THREE.Box3()
      .setFromObject(fallback(item))
      .getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(item.width, 6)
    expect(size.z).toBeCloseTo(item.depth, 6)
  })

  it("preserves the selectable fallback after GLB failure and retries on the next request", async () => {
    const load = vi
      .spyOn(GLTFLoader.prototype, "load")
      .mockImplementation((_url, _onLoad, _onProgress, onError) => {
        queueMicrotask(() => onError?.(new Error("404")))
      })
    const item = { ...catalog[0], modelUrl: "/models/missing.glb" }
    const group = new THREE.Group()
    const original = fallback(item)
    group.add(original)
    group.userData.furnitureId = "placed-1"
    const dispose = vi.fn()
    const onLoaded = vi.fn()
    expect(
      await upgradeFurnitureModel(group, item, () => true, dispose, onLoaded)
    ).toBe(false)
    expect(group.children).toEqual([original])
    expect(group.userData.furnitureId).toBe("placed-1")
    expect(dispose).not.toHaveBeenCalled()
    expect(onLoaded).not.toHaveBeenCalled()
    await upgradeFurnitureModel(group, item, () => true, dispose, onLoaded)
    expect(load).toHaveBeenCalledTimes(2)
  })

  it("does not replace a detached project's model when a late load succeeds", async () => {
    vi.spyOn(GLTFLoader.prototype, "load").mockImplementation(
      (_url, onLoad) => {
        const scene = new THREE.Group()
        scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)))
        queueMicrotask(() => onLoad({ scene } as Parameters<typeof onLoad>[0]))
      }
    )
    const item = { ...catalog[0], modelUrl: "/models/obsolete.glb" }
    const group = new THREE.Group()
    const original = fallback(item)
    group.add(original)
    expect(
      await upgradeFurnitureModel(group, item, () => false, vi.fn(), vi.fn())
    ).toBe(false)
    expect(group.children).toEqual([original])
  })
})
