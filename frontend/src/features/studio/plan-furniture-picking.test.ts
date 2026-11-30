// @vitest-environment happy-dom
import * as THREE from "three"
import { afterEach, expect, it, vi } from "vite-plus/test"
import { catalog } from "./data"
import { placeFurnitureModel } from "./scene-models"
import { upgradePlanFurniture } from "./plan-furniture-image"

afterEach(() => vi.restoreAllMocks())

function imageWithTransparentLeftHalf() {
  const texture = new THREE.Texture(new Image(96, 96))
  const pixels = new Uint8ClampedArray(96 * 96 * 4)
  for (let y = 0; y < 96; y++)
    for (let x = 48; x < 96; x++) pixels[(y * 96 + x) * 4 + 3] = 255
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: () => ({ width: 96, height: 96, data: pixels }),
  } as unknown as CanvasRenderingContext2D)
  return vi
    .spyOn(THREE.TextureLoader.prototype, "loadAsync")
    .mockResolvedValue(texture)
}

function placement() {
  const group = new THREE.Group()
  const fallback = new THREE.Group()
  group.add(fallback)
  return { group, fallback, release: vi.fn(), ready: vi.fn() }
}

it("keeps transparent pixels open for clicks and uses the same dimensions and rotation as the item", async () => {
  const loader = imageWithTransparentLeftHalf()
  const item = catalog.find((value) => value.id === "chair-shell")!
  const { group, fallback, release, ready } = placement()
  group.rotation.y = Math.PI / 2
  expect(
    await upgradePlanFurniture(group, item, () => true, release, ready)
  ).toBe(true)
  expect(loader).toHaveBeenCalledWith(
    expect.stringContaining("/models/plan/chair-shell.webp")
  )
  expect(release).toHaveBeenCalledExactlyOnceWith(fallback)
  expect(ready).toHaveBeenCalledTimes(1)
  group.updateMatrixWorld(true)
  const bounds = new THREE.Box3()
    .setFromObject(group)
    .getSize(new THREE.Vector3())
  expect(bounds.x).toBeCloseTo(item.depth)
  expect(bounds.z).toBeCloseTo(item.width)
  function hit(z: number) {
    return new THREE.Raycaster(
      new THREE.Vector3(0, 1, z),
      new THREE.Vector3(0, -1, 0)
    ).intersectObject(group, true).length
  }
  expect(hit(item.width / 4)).toBe(0)
  expect(hit(-item.width / 4)).toBeGreaterThan(0)
})

it("keeps the editable symbol after a failed request and skips a detached scene when retrying", async () => {
  const loader = imageWithTransparentLeftHalf()
  const item = catalog.find((value) => value.id === "table-oak")!
  const { group, fallback, release, ready } = placement()
  loader.mockRejectedValueOnce(new Error("offline"))
  expect(
    await upgradePlanFurniture(group, item, () => true, release, ready)
  ).toBe(false)
  expect(group.children).toEqual([fallback])
  expect(
    await upgradePlanFurniture(group, item, () => false, release, ready)
  ).toBe(false)
  expect(loader).toHaveBeenCalledTimes(2)
  expect(group.children).toEqual([fallback])
  expect(release).not.toHaveBeenCalled()
  expect(ready).not.toHaveBeenCalled()
  expect(
    await upgradePlanFurniture(group, item, () => true, release, ready)
  ).toBe(true)
  expect(loader).toHaveBeenCalledTimes(2)
})

it("mirrors a rotated image and its transparent click area in the local furniture axes", async () => {
  imageWithTransparentLeftHalf()
  const entry = catalog.find((item) => item.id === "chair-sand")!
  const piece = { ...entry, catalogId: entry.id, x: 2, z: 2, rotation: 90 }
  const { group, release, ready } = placement()
  await upgradePlanFurniture(group, entry, () => true, release, ready)
  const hit = (z: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(0, 1, z),
      new THREE.Vector3(0, -1, 0)
    ).intersectObject(group).length > 0
  const apply = (flipX: boolean, flipZ: boolean) => {
    const updated = { ...piece, flipX, flipZ }
    placeFurnitureModel(group, updated, { width: 4, depth: 4 })
    group.updateMatrixWorld(true)
  }
  apply(false, false)
  expect([hit(0.1), hit(-0.1)]).toEqual([true, false])
  apply(true, false)
  expect([hit(0.1), hit(-0.1)]).toEqual([false, true])
  apply(true, true)
  expect(group.localToWorld(new THREE.Vector3(0, 0, 0.1)).x).toBeCloseTo(0.1)
  apply(false, false)
  expect([hit(0.1), hit(-0.1)]).toEqual([true, false])
})

it("selects a 14 mm drying rod while leaving the clear space beside it open", async () => {
  const item = catalog.find((entry) => entry.id === "laundry-drying-rack")!
  vi.spyOn(THREE.TextureLoader.prototype, "loadAsync").mockResolvedValue(
    new THREE.Texture(new Image(384, 167))
  )
  // The opaque strip has the same width and local position as the third wing rod.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: vi.fn(),
    getImageData: (_x: number, _y: number, width: number, height: number) => {
      const data = new Uint8ClampedArray(width * height * 4)
      const step = item.width / width
      for (let x = 0; x < width; x++) {
        const left = x * step - item.width / 2
        const coverage = Math.max(
          0,
          Math.min(left + step, -0.333) - Math.max(left, -0.347)
        )
        for (let y = 0; y < height; y++)
          data[(y * width + x) * 4 + 3] = (255 * coverage) / step
      }
      return { width, height, data }
    },
  } as unknown as CanvasRenderingContext2D)
  const { group, release, ready } = placement()
  expect(
    await upgradePlanFurniture(group, item, () => true, release, ready)
  ).toBe(true)
  group.updateMatrixWorld(true)
  const at = (x: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(x, 1, 0.13),
      new THREE.Vector3(0, -1, 0)
    ).intersectObject(group, true)
  expect(at(-0.34).length).toBeGreaterThan(0)
  expect(at(-0.326)).toHaveLength(0)
})
