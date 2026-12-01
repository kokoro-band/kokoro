import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, expect, it, vi } from "vite-plus/test"
import { upgradeFurnitureModel } from "./furniture-models"
import { furniturePrice } from "./house-navigation"
import { matchPhotoFurnitureModel } from "./photo-furniture-model"
import { makeCustomFurniture } from "./photo-measure"
import { makeFurnitureModel } from "./scene-models"
import type { Furniture } from "./types"

afterEach(() => vi.restoreAllMocks())

const bounds = { width: 8, depth: 8 }
const photo = (
  category: Furniture["category"],
  widthCm: number,
  depthCm: number,
  heightCm: number
) =>
  makeCustomFurniture({
    name: "직접 잰 내 가구",
    category,
    widthCm,
    depthCm,
    heightCm,
  })

it.each([
  ["의자", 65, 65, 80, "chair-shell"],
  ["의자", 65, 65, 88, "chair-sand"],
  ["침대", 165, 212, 98, "bed-linen"],
  ["설비", 59, 62, 172, "kitchen-fridge"],
] as const)(
  "selects a %s model for %i × %i × %i cm without changing its saved identity",
  (category, width, depth, height, expected) => {
    const item = photo(category, width, depth, height)
    const before = structuredClone(item)
    for (const mode of ["2d", "3d", "vr"] as const) {
      const display = makeFurnitureModel(item, bounds, mode)
      expect(display.catalogItem?.id).toBe(expected)
      expect(display.group.userData.furnitureId).toBe(item.id)
    }
    expect(item).toEqual(before)
    expect(item.catalogId).toBe("custom-box")
    expect(furniturePrice(item)).toBe(0)
  }
)

it("uses a selected same-category model across views and recovers for missing or mismatched models", () => {
  const item = photo("의자", 65, 65, 80)
  for (const mode of ["2d", "3d", "vr"] as const) {
    for (const [modelCatalogId, expected] of [
      ["chair-sand", "chair-sand"],
      ["retired-chair", "chair-shell"],
      ["sofa-cloud", "chair-shell"],
    ]) {
      const chosen = { ...item, modelCatalogId }
      const display = makeFurnitureModel(chosen, bounds, mode)
      expect(display.catalogItem?.id).toBe(expected)
      expect(display.catalogItem).toMatchObject({
        width: 0.65,
        depth: 0.65,
        measuredHeight: 0.8,
      })
      expect(furniturePrice(chosen)).toBe(0)
    }
  }
})

it.each([NaN, Infinity, 0, -1])(
  "leaves an invalid measured dimension %s unmatched",
  (height) => {
    expect(
      matchPhotoFurnitureModel("의자", { width: 0.6, depth: 0.6, height })
    ).toBeUndefined()
  }
)

it("uses the measured footprint in the overhead image and all three dimensions on the floor in 3D and VR", async () => {
  const item = photo("침대", 157, 198, 104)
  const loader = vi
    .spyOn(GLTFLoader.prototype, "load")
    .mockImplementation((_url, onLoad) => {
      const scene = new THREE.Group()
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 2))
      mesh.position.set(3, 7, -4)
      scene.add(mesh)
      queueMicrotask(() => onLoad({ scene } as Parameters<typeof onLoad>[0]))
    })
  for (const mode of ["2d", "3d", "vr"] as const) {
    const { group, catalogItem } = makeFurnitureModel(item, bounds, mode)
    expect(catalogItem?.id).toBe("bed-linen")
    expect(catalogItem?.width).toBe(1.57)
    expect(catalogItem?.depth).toBe(1.98)
    if (mode === "2d") continue
    expect(
      await upgradeFurnitureModel(
        group,
        catalogItem!,
        () => true,
        vi.fn(),
        vi.fn()
      )
    ).toBe(true)
    const box = new THREE.Box3().setFromObject(group)
    const size = box.getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(1.57, 6)
    expect(size.z).toBeCloseTo(1.98, 6)
    expect(size.y).toBeCloseTo(1.04, 6)
    expect(box.min.y).toBeCloseTo(0, 6)
    expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(group.position.x)
    expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(group.position.z)
  }
  expect(loader).toHaveBeenCalledTimes(1)
})

it("keeps the original measured box when the GLB download fails or no model matches", async () => {
  vi.spyOn(GLTFLoader.prototype, "load").mockImplementation(
    (_url, _load, _progress, error) =>
      queueMicrotask(() => error?.(new Error("offline")))
  )
  for (const category of ["소파", "기타"] as const) {
    const item = photo(category, 207, 91, 84)
    const { group, catalogItem } = makeFurnitureModel(item, bounds, "vr")
    if (category === "소파") {
      expect(catalogItem).toBeDefined()
      expect(
        await upgradeFurnitureModel(
          group,
          catalogItem!,
          () => true,
          vi.fn(),
          vi.fn()
        )
      ).toBe(false)
    } else expect(catalogItem).toBeUndefined()
    const size = new THREE.Box3()
      .setFromObject(group)
      .getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(2.07, 6)
    expect(size.y).toBeCloseTo(0.84, 6)
    expect(size.z).toBeCloseTo(0.91, 6)
    expect(group.userData.furnitureId).toBe(item.id)
  }
})
