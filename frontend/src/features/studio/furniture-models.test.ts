/// <reference types="node" />
import { readFileSync } from "node:fs"
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { catalog, sampleProject } from "./data"
import { placeFurnitureModel } from "./scene-models"
import { makeFallbackModel } from "./furniture-fallback"
import { upgradeFurnitureModel } from "./furniture-models"
import type { CatalogItem } from "./types"

// Geometry checks run in Node without a browser image decoder. Material files
// are checked separately and the normal renderer loads them in browser QA.
function geometryLoader() {
  return new GLTFLoader().register(() => ({
    name: "Geometry test textures",
    loadTexture: () => Promise.resolve(new THREE.Texture()),
  }))
}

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
  "ikea-70351886": 0.765,
  "ikea-50351892": 0.765,
  "ikea-19240788": 1,
  "ikea-10449909": 0.45,
  "ikea-70353022": 0.5,
  "ikea-90534003": 0.53,
  "bath-compact-toilet": 0.78,
  "kitchen-sink-unit": 1.14,
  "kitchen-fridge": 1.72,
  "rug-stripe": 0.0118,
  "rug-round": 0.014,
  "bath-slim-vanity": 0.98,
  "bath-glass-shower": 2.02,
  "kitchen-induction-base": 0.9,
  "bed-single-storage": 0.9,
  "table-reading-nightstand": 1.04,
  "decor-standing-mirror": 1.66,
  "air-floor-ac": 1.74,
  "air-cylinder-purifier": 0.56,
  "air-pedestal-fan": 1.12,
  "laundry-drum-washer": 0.8,
  "laundry-woven-basket": 0.52,
  "laundry-drying-rack": 0.95,
  "storage-entry-shoe-cabinet": 0.99,
  "chair-entry-shoe-bench": 0.46,
  "storage-entry-coat-rack": 1.67,
}

it("publishes the complete furniture collection", () => {
  expect(catalog.map((item) => item.id).sort()).toEqual(
    Object.keys(modelHeights).sort()
  )
})

it.each(["sofa-01", "chair-01"])(
  "faces the coffee table from the seat of %s in the starter home",
  async (id) => {
    const seat = sampleProject.furniture.find((item) => item.id === id)!
    const table = sampleProject.furniture.find(
      (item) => item.id === "table-01"
    )!
    const bytes = readFileSync(
      new URL(`../../../public/models/${seat.catalogId}.glb`, import.meta.url)
    )
    const { scene } = await geometryLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
      ""
    )
    const bounds = new THREE.Box3().setFromObject(scene)
    const center = bounds.getCenter(new THREE.Vector3())
    scene.position.set(-center.x, -bounds.min.y, -center.z)
    const placed = new THREE.Group()
    placed.add(scene)
    placeFurnitureModel(placed, seat, sampleProject.dimensions)
    placed.updateMatrixWorld(true)

    // A ray above the seat should pass its centre before meeting the backrest.
    const toTable = new THREE.Vector3(table.x - seat.x, 0, table.z - seat.z)
    const origin = placed.position.clone().add(toTable)
    origin.y = 0.65
    const towardSeat = toTable.normalize().negate()
    const [backrest] = new THREE.Raycaster(origin, towardSeat).intersectObject(
      placed,
      true
    )
    expect(backrest).toBeDefined()
    expect(backrest.point.sub(placed.position).dot(towardSeat)).toBeGreaterThan(
      0
    )
  }
)

it.each([
  ["sofa-cloud", "Clay cotton throw"],
  ["sofa-moss", "Oat boucle pillow"],
])("shows a second textile on %s above the seat", async (id, fabric) => {
  const bytes = readFileSync(
    new URL(`../../../public/models/${id}.glb`, import.meta.url)
  )
  const { scene } = await geometryLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ""
  )
  const textile = new THREE.Box3()
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh && object.material.name === fabric) {
      textile.expandByObject(object)
    }
  })
  const size = textile.getSize(new THREE.Vector3())
  expect(size.x).toBeGreaterThan(0.25)
  expect(size.y).toBeGreaterThan(0.14)
  expect(size.z).toBeGreaterThan(0.08)
  expect(textile.max.y).toBeGreaterThan(0.4)
})

it.each([
  ["sofa-cloud", true],
  ["sofa-moss", true],
  ["sofa-reading", true],
  ["chair-shell", true],
  ["chair-sand", true],
  ["ikea-19240788", true],
  ["chair-bench", false],
  ["chair-stool", false],
] as const)(
  "keeps the loading and finished seat facing the same side for %s",
  async (id, hasBack) => {
    const product = catalog.find((item) => item.id === id)!
    const data = readFileSync(
      new URL(`../../../public/models/${id}.glb`, import.meta.url)
    )
    const { scene } = await geometryLoader().parseAsync(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
      ""
    )
    const displayed = [scene, fallback(product)]
    for (const model of displayed) {
      model.updateMatrixWorld(true)
      // The front of a catalog seat faces +Z. A ray just above its cushion should
      // first meet the backrest beyond the centre, or pass through a backless seat.
      const ray = new THREE.Raycaster(
        new THREE.Vector3(0, 0.65, 2),
        new THREE.Vector3(0, 0, -1)
      )
      const [hit] = ray.intersectObject(model, true)
      if (hasBack) {
        expect(hit).toBeDefined()
        expect(hit.point.z).toBeLessThan(0)
      } else {
        expect(hit).toBeUndefined()
        const size = new THREE.Box3()
          .setFromObject(model)
          .getSize(new THREE.Vector3())
        expect(size.x).toBeCloseTo(product.width, 2)
        expect(size.z).toBeCloseTo(product.depth, 2)
        expect(size.y).toBeCloseTo(modelHeights[id], 2)
      }
    }
  }
)

it("keeps photo furniture as one box at its measured size", () => {
  const size = { width: 0.67, depth: 0.58, height: 0.9 }
  const custom = makeFallbackModel({
    id: "my-chair",
    catalogId: "custom-box",
    name: "내 의자",
    category: "의자",
    x: 0,
    z: 0,
    rotation: 0,
    color: "#aa8866",
    size,
  })
  expect(custom.children).toHaveLength(1)
  const dimensions = new THREE.Box3()
    .setFromObject(custom)
    .getSize(new THREE.Vector3())
  expect(dimensions.x).toBeCloseTo(size.width)
  expect(dimensions.y).toBeCloseTo(size.height)
  expect(dimensions.z).toBeCloseTo(size.depth)
})

it("shows the olive canopy from above instead of mostly exposed pot and branches", async () => {
  const bytes = readFileSync(
    new URL("../../../public/models/plant-olive.glb", import.meta.url)
  )
  const { scene } = await geometryLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ""
  )
  let foliageSamples = 0
  for (let ix = 0; ix < 10; ix++) {
    for (let iz = 0; iz < 10; iz++) {
      const ray = new THREE.Raycaster(
        new THREE.Vector3((ix - 4.5) * 0.05, 1.3, (iz - 4.5) * 0.05),
        new THREE.Vector3(0, -1, 0)
      )
      const [hit] = ray.intersectObject(scene)
      if (
        hit &&
        hit.point.y > 0.5 &&
        /leaf/i.test(
          (hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.Material>)
            .material.name
        )
      )
        foliageSamples++
    }
  }
  expect(foliageSamples).toBeGreaterThanOrEqual(50)
})

it.each([
  ["ikea-70351886", "ecebe5"],
  ["ikea-50351892", "382d28"],
])(
  "keeps all four bays open and the selected finish on %s",
  async (id, color) => {
    const file = new URL(`../../../public/models/${id}.glb`, import.meta.url)
    const { scene } = await geometryLoader().parseAsync(
      Uint8Array.from(readFileSync(file)).buffer,
      ""
    )
    const hits = (x: number, y: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, y, 1),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(scene)
    for (const x of [-0.18, 0.18]) {
      for (const y of [0.19, 0.57]) expect(hits(x, y)).toHaveLength(0)
    }
    for (const [x, y] of [
      [0, 0.2],
      [0.19, 0.3825],
      [-0.375, 0.55],
      [0.18, 0.755],
    ]) {
      const hit = hits(x, y)[0]
      expect(hit).toBeDefined()
      const panel = hit.object as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >
      expect(panel.material.color.getHexString()).toBe(color)
    }
  }
)

it.each(["published", "fallback"])(
  "keeps the %s armchair open under a 40 cm seat with birch arms and a reclining back",
  async (variant) => {
    const item = catalog.find((entry) => entry.id === "ikea-19240788")
    expect(item).toBeDefined()
    const model =
      variant === "fallback"
        ? fallback(item!)
        : (
            await geometryLoader().parseAsync(
              Uint8Array.from(
                readFileSync(
                  new URL(
                    "../../../public/models/ikea-19240788.glb",
                    import.meta.url
                  )
                )
              ).buffer,
              ""
            )
          ).scene
    model.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(model)
    expect(bounds.max.y).toBeCloseTo(1, 3)
    expect(bounds.min.y).toBeCloseTo(0, 3)
    const down = (x: number, z: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, 1.15, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObject(model)[0]
    const seat = down(0, 0.1)
    expect(seat.point.y).toBeCloseTo(0.4, 1)
    for (const x of [-0.32, 0.32]) {
      const arm = down(x, 0)
      expect(arm.point.y).toBeGreaterThan(0.54)
      expect(arm.object).not.toBe(seat.object)
    }
    // The lower front stretcher spans the opening beneath the cushion.
    const frontRail = new THREE.Raycaster(
      new THREE.Vector3(0, 0.275, 1),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(model)[0]
    expect(frontRail?.point.z).toBeGreaterThan(0.27)
    if (variant === "published") {
      const surfaceDepth = (y: number) =>
        new THREE.Raycaster(
          new THREE.Vector3(0, y, 1),
          new THREE.Vector3(0, 0, -1)
        ).intersectObject(model)[0].point.z
      // Quilting produces repeated shallow ridges, below the smooth head cushion.
      const depths = Array.from({ length: 41 }, (_, i) =>
        surfaceDepth(0.55 + i * 0.002)
      )
      const curvature = depths
        .slice(1, -1)
        .map((z, i) => Math.abs(depths[i] + depths[i + 2] - 2 * z))
      expect(
        curvature.filter((delta) => delta > 0.00025).length
      ).toBeGreaterThan(4)
    }
    const back = down(0, -0.35)
    expect(back.point.y).toBeGreaterThan(0.8)
    const space = new THREE.Raycaster(
      new THREE.Vector3(-1, 0.2, 0),
      new THREE.Vector3(1, 0, 0)
    )
    expect(space.intersectObject(model)).toHaveLength(0)
  }
)

it.each(["published", "fallback"])(
  "preserves a square table, a lattice chest and a recessed round tray in %s",
  async (variant) => {
    async function rays(id: string) {
      const item = catalog.find((entry) => entry.id === id)
      expect(item, id).toBeDefined()
      const model =
        variant === "fallback"
          ? fallback(item!)
          : (
              await geometryLoader().parseAsync(
                Uint8Array.from(
                  readFileSync(
                    new URL(`../../../public/models/${id}.glb`, import.meta.url)
                  )
                ).buffer,
                ""
              )
            ).scene
      model.updateMatrixWorld(true)
      expect(new THREE.Box3().setFromObject(model).max.y).toBeCloseTo(
        modelHeights[id],
        3
      )
      return {
        front: (x: number, y: number) =>
          new THREE.Raycaster(
            new THREE.Vector3(x, y, 1),
            new THREE.Vector3(0, 0, -1)
          ).intersectObject(model),
        top: (x: number, z: number) =>
          new THREE.Raycaster(
            new THREE.Vector3(x, 1, z),
            new THREE.Vector3(0, -1, 0)
          ).intersectObject(model)[0],
      }
    }
    const square = await rays("ikea-10449909")
    expect(square.front(0, 0.25)).toHaveLength(0)
    expect(square.front(0.25, 0.25).length).toBeGreaterThan(0)
    expect(square.top(0.24, 0.24).point.y).toBeCloseTo(0.45, 3)

    const chest = await rays("ikea-70353022")
    const crosses = (values: number[]) =>
      values.filter((v, i) => i > 0 && v !== values[i - 1]).length
    const samples = Array.from({ length: 180 }, (_, i) => i)
    // The open weave lets light pass through the front and the removable lid.
    expect(
      crosses(
        samples.map((i) =>
          Number(!!chest.front((i - 90) * 0.004, 0.238).length)
        )
      )
    ).toBeGreaterThan(20)
    expect(
      crosses(
        samples.map((i) =>
          Number(chest.top((i - 90) * 0.004, 0.085)?.point.y > 0.48)
        )
      )
    ).toBeGreaterThan(20)

    const tray = await rays("ikea-90534003")
    expect(tray.top(0.19, 0.19)).toBeUndefined()
    const center = tray.top(0, 0).point.y
    expect(center).toBeGreaterThan(0.47)
    expect(tray.top(0.217, 0.02).point.y).toBeGreaterThan(center + 0.012)
    expect(tray.front(0.08, 0.24)).toHaveLength(0)
  }
)

it.each(["published", "fallback"])(
  "keeps a recessed bowl, raised lid, tank and sink tap in %s",
  async (variant) => {
    async function surface(id: string) {
      const item = catalog.find((entry) => entry.id === id)
      expect(item, id).toBeDefined()
      const model =
        variant === "fallback"
          ? fallback(item!)
          : (
              await geometryLoader().parseAsync(
                Uint8Array.from(
                  readFileSync(
                    new URL(`../../../public/models/${id}.glb`, import.meta.url)
                  )
                ).buffer,
                ""
              )
            ).scene
      model.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(model)
      expect(box.min.y).toBeCloseTo(0, 3)
      expect(box.max.y).toBeCloseTo(modelHeights[id], 3)
      return (x: number, z: number) =>
        new THREE.Raycaster(
          new THREE.Vector3(x, 2, z),
          new THREE.Vector3(0, -1, 0)
        ).intersectObject(model)[0]?.point.y ?? 0
    }
    const toilet = await surface("bath-compact-toilet")
    expect(toilet(0, 0.1)).toBeLessThan(0.3) // open bowl
    expect(toilet(0.153, 0.11)).toBeGreaterThan(0.405) // seat above the ceramic rim
    expect(toilet(0.172, 0.1)).toBeLessThan(toilet(0.153, 0.11))
    expect(toilet(0, -0.108)).toBeGreaterThan(0.55) // raised lid
    expect(toilet(0, -0.255)).toBeGreaterThan(0.73) // cistern
    const sink = await surface("kitchen-sink-unit")
    expect(sink(-0.17, 0.08)).toBeLessThan(0.745)
    expect(sink(-0.17, 0.08)).toBeGreaterThan(0.69)
    expect(sink(0.26, 0.08)).toBeCloseTo(0.86, 2)
    expect(sink(-0.1, -0.145)).toBeGreaterThan(1.08)
  }
)

it.each(["published", "fallback"])(
  "keeps the freezer gasket, two grips, toe grille and floor pads on the %s fridge",
  async (variant) => {
    const item = catalog.find((entry) => entry.id === "kitchen-fridge")
    expect(item).toBeDefined()
    const model =
      variant === "fallback"
        ? fallback(item!)
        : (
            await geometryLoader().parseAsync(
              Uint8Array.from(
                readFileSync(
                  new URL(
                    "../../../public/models/kitchen-fridge.glb",
                    import.meta.url
                  )
                )
              ).buffer,
              ""
            )
          ).scene
    model.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(model)
    expect(bounds.min.y).toBeCloseTo(0, 3)
    expect(bounds.max.y).toBeCloseTo(1.72, 3)
    const front = (x: number, y: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, y, 1),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(model)[0]?.point.z ?? -1
    const top = front(0, 1.3),
      freezer = front(0, 0.4),
      seam = front(0, 0.69)
    expect(top).toBeGreaterThan(seam + 0.025)
    expect(freezer).toBeGreaterThan(seam + 0.025)
    expect(front(-0.224, 0.92)).toBeGreaterThan(top + 0.025)
    expect(front(-0.224, 0.51)).toBeGreaterThan(freezer + 0.025)
    expect(front(0, 0.013)).toBe(-1)
    expect(front(0.225, 0.013)).toBeGreaterThan(0)
    expect(front(0.05, 0.06)).toBeGreaterThan(front(0.05, 0.068) + 0.003)
  }
)

it("connects the lamp shade to the end of the arc", async () => {
  const bytes = readFileSync(
    new URL("../../../public/models/lamp-arc.glb", import.meta.url)
  )
  const { scene } = await geometryLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ""
  )
  const ray = new THREE.Raycaster(
    new THREE.Vector3(0.4, 1.56, 0.134),
    new THREE.Vector3(-1, 0, 0)
  )
  expect(ray.intersectObject(scene).length).toBeGreaterThan(0)
})

it.each(catalog)(
  "publishes a normalized $id model and matching thumbnail",
  async (item) => {
    const model = readFileSync(
      new URL(`../../../public${item.modelUrl}`, import.meta.url)
    )
    const { scene, scenes } = await geometryLoader().parseAsync(
      Uint8Array.from(model).buffer,
      ""
    )
    expect(scenes).toHaveLength(1)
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
  it("continues to show older unlisted tables with arbitrary catalog IDs", () => {
    const known = catalog.find((entry) => entry.id === "table-oak")!
    const model = fallback({ ...known, id: "constructor" })
    expect(new THREE.Box3().setFromObject(model).isEmpty()).toBe(false)
  })

  it.each(["ikea-70351886", "ikea-50351892"])(
    "keeps all four openings and the published height while %s is loading",
    (id) => {
      const item = catalog.find((entry) => entry.id === id)!
      const model = fallback(item)
      const bounds = new THREE.Box3().setFromObject(model)
      expect(bounds.min.y).toBeCloseTo(0, 5)
      expect(bounds.max.y).toBeCloseTo(0.765, 5)
      const hit = (x: number, y: number) =>
        new THREE.Raycaster(
          new THREE.Vector3(x, y, 1),
          new THREE.Vector3(0, 0, -1)
        ).intersectObject(model).length
      for (const height of [0.2, 0.565]) {
        expect(hit(0, height)).toBeGreaterThan(0)
        expect(hit(-0.18, height)).toBe(0)
        expect(hit(0.18, height)).toBe(0)
      }
    }
  )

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

async function fixtureSurface(id: string, variant: string) {
  const item = catalog.find((entry) => entry.id === id)
  expect(item, id).toBeDefined()
  const model =
    variant === "fallback"
      ? fallback(item!)
      : (
          await geometryLoader().parseAsync(
            Uint8Array.from(
              readFileSync(
                new URL(`../../../public/models/${id}.glb`, import.meta.url)
              )
            ).buffer,
            ""
          )
        ).scene
  model.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(model)
  expect(bounds.min.y).toBeCloseTo(0, 3)
  expect(bounds.max.y).toBeCloseTo(modelHeights[id], 3)
  expect(bounds.max.x - bounds.min.x).toBeCloseTo(item!.width, 3)
  expect(bounds.max.z - bounds.min.z).toBeCloseTo(item!.depth, 3)
  const top = (x: number, z: number) =>
    new THREE.Raycaster(
      new THREE.Vector3(x, 3, z),
      new THREE.Vector3(0, -1, 0)
    ).intersectObject(model)[0]
  return { model, top }
}

it.each(["published", "fallback"])(
  "shows the compact inset sink, glazed shower and three induction rings in the %s fixtures",
  async (variant) => {
    const sink = await fixtureSurface("bath-slim-vanity", variant)
    expect(sink.top(0, 0.075)!.point.y).toBeLessThan(0.75)
    expect(sink.top(0.23, 0.04)!.point.y).toBeCloseTo(0.83, 2)
    expect(sink.top(0, -0.144)!.point.y).toBeGreaterThan(0.94)
    const shower = await fixtureSurface("bath-glass-shower", variant)
    const front = new THREE.Raycaster(
      new THREE.Vector3(0.1, 1.4, 1),
      new THREE.Vector3(0, 0, -1)
    ).intersectObject(shower.model)[0]
    const side = new THREE.Raycaster(
      new THREE.Vector3(1, 1.4, 0),
      new THREE.Vector3(-1, 0, 0)
    ).intersectObject(shower.model)[0]
    for (const pane of [front, side]) {
      const material = (
        pane.object as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.MeshStandardMaterial
        >
      ).material
      expect(material.transparent).toBe(true)
      expect(material.opacity).toBeGreaterThan(0.1)
      expect(material.opacity).toBeLessThan(0.4)
    }
    expect(shower.top(0.16, 0.1)!.point.y).toBeLessThan(0.09)
    expect(shower.top(-0.15, -0.12)!.point.y).toBeGreaterThan(1.85)
    const hob = await fixtureSurface("kitchen-induction-base", variant)
    for (const [x, z, radius] of [
      [-0.15, 0, 0.126],
      [0.15, -0.1, 0.083],
      [0.15, 0.1, 0.065],
    ]) {
      const ring = hob.top(x + radius, z)!
      const center = hob.top(x, z)!
      expect(ring.point.y).toBeGreaterThan(center.point.y + 0.001)
    }
  }
)

it.each(["published", "fallback"])(
  "keeps the glazed drum door, open weave and hinged rack distinguishable in %s",
  async (variant) => {
    const washer = await fixtureSurface("laundry-drum-washer", variant)
    const front = (model: THREE.Object3D, x: number, y: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, y, 1),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(model)[0]
    const glass = front(washer.model, 0, 0.405)
    const material = (
      glass.object as THREE.Mesh<
        THREE.BufferGeometry,
        THREE.MeshStandardMaterial
      >
    ).material
    expect(material.transparent).toBe(true)
    expect(material.opacity).toBeGreaterThan(0.25)
    expect(material.opacity).toBeLessThan(0.85)
    expect(front(washer.model, 0.173, 0.405).point.z).toBeGreaterThan(
      glass.point.z
    )
    const basket = await fixtureSurface("laundry-woven-basket", variant)
    expect(basket.top(0, 0)!.point.y).toBeLessThan(0.04)
    expect(basket.top(0.19, 0.13)!.point.y).toBeGreaterThan(0.43)
    const woven = front(basket.model, 0.02, 0.135)
    const gap = front(basket.model, 0.02, 0.15)
    expect(woven.point.z).toBeGreaterThan(0.14)
    expect(gap).toBeUndefined()
    const rack = await fixtureSurface("laundry-drying-rack", variant)
    expect(rack.top(0, 0.13)!.point.y).toBeCloseTo(0.814, 2)
    expect(rack.top(0.5, 0.13)!.point.y).toBeGreaterThan(0.88)
    expect(rack.top(0.035, 0.13)).toBeUndefined()
    expect(front(rack.model, 0, 0.414).point.z).toBeGreaterThan(0.19)
  }
)

it.each(["published", "fallback"])(
  "keeps the air outlets, purifier grille and open fan guard in %s",
  async (variant) => {
    const ac = await fixtureSurface("air-floor-ac", variant)
    const front = (model: THREE.Object3D, x: number, y: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, y, 1),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(model)[0]
    const outlet = front(ac.model, 0, 1.36),
      body = front(ac.model, 0, 0.72)
    expect(outlet.point.z).toBeGreaterThan(body.point.z + 0.001)
    for (const y of [1.082, 1.194, 1.306, 1.418, 1.53]) {
      for (const x of [-0.07, 0, 0.07]) {
        const blade = front(ac.model, x, y)
        const channel = front(ac.model, x, y + 0.025)
        expect(blade.point.z - channel.point.z).toBeGreaterThan(0.002)
      }
    }
    const purifier = await fixtureSurface("air-cylinder-purifier", variant)
    expect(purifier.top(0.13, 0.13)).toBeUndefined()
    expect(purifier.top(0.144, 0)!.point.y).toBeGreaterThan(
      purifier.top(0.08, 0.034)!.point.y + 0.004
    )
    const fan = await fixtureSurface("air-pedestal-fan", variant)
    expect(front(fan.model, 0.14, 0.58)).toBeUndefined()
    expect(front(fan.model, 0, 0.58)).toBeDefined()
    expect(front(fan.model, 0, 0.92)).toBeDefined()
    // The fan head includes empty spaces between the blades and the guard wires.
    const hits = Array.from({ length: 32 }, (_, i) => {
      const a = ((i + 0.41) * Math.PI) / 16
      return front(fan.model, 0.125 * Math.cos(a), 0.92 + 0.125 * Math.sin(a))
    })
    expect(hits.filter(Boolean).length).toBeGreaterThan(5)
    expect(hits.filter(Boolean).length).toBeLessThan(32)
  }
)

it.each([
  { id: "air-floor-ac", maxDraws: 12 },
  { id: "air-cylinder-purifier", maxDraws: 12 },
  { id: "air-pedestal-fan", maxDraws: 12 },
  { id: "bed-single-storage", maxDraws: 13 },
  { id: "table-reading-nightstand", maxDraws: 13 },
  { id: "decor-standing-mirror", maxDraws: 9 },
  { id: "storage-entry-shoe-cabinet", maxDraws: 10 },
  { id: "chair-entry-shoe-bench", maxDraws: 10 },
  { id: "storage-entry-coat-rack", maxDraws: 10 },
])("keeps $id within the indoor VR asset budget", async ({ id, maxDraws }) => {
  const bytes = readFileSync(
    new URL(`../../../public/models/${id}.glb`, import.meta.url)
  )
  expect(bytes.byteLength).toBeLessThan(180_000)
  const { scene } = await new GLTFLoader().parseAsync(
    Uint8Array.from(bytes).buffer,
    ""
  )
  let draws = 0
  let triangles = 0
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    draws += Array.isArray(object.material) ? object.material.length : 1
    const geometry = object.geometry
    triangles +=
      (geometry.index?.count ?? geometry.attributes.position.count) / 3
  })
  expect(draws).toBeLessThanOrEqual(maxDraws)
  expect(triangles).toBeLessThan(7_000)
})

it.each(["published", "fallback"])(
  "shows bedside drawers, the reading lamp and a freestanding arch in %s",
  async (variant) => {
    const bed = await fixtureSurface("bed-single-storage", variant)
    const edge = (model: THREE.Object3D, height: number, depth: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(2, height, depth),
        new THREE.Vector3(-1, 0, 0)
      ).intersectObject(model)[0]?.point.x
    expect(edge(bed.model, 0.265, -0.49)!).toBeGreaterThan(
      edge(bed.model, 0.14, -0.49)! + 0.008
    )
    expect(bed.top(0, -0.68)!.point.y).toBeGreaterThan(
      bed.top(0, 0.36)!.point.y + 0.04
    )
    const nightstand = await fixtureSurface("table-reading-nightstand", variant)
    expect(nightstand.top(-0.07, -0.018)!.point.y).toBeGreaterThan(0.92)
    expect(nightstand.top(0.12, 0.12)!.point.y).toBeCloseTo(0.49, 2)
    const front = (model: THREE.Object3D, x: number, y: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, y, 2),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(model)[0]
    expect(front(nightstand.model, 0, 0.25)).toBeUndefined()
    const mirror = await fixtureSurface("decor-standing-mirror", variant)
    expect(front(mirror.model, 0.22, 1.62)).toBeUndefined()
    const face = front(mirror.model, 0, 1.3)
    expect(face.point.z).toBeLessThan(front(mirror.model, 0, 0.3).point.z - 0.1)
    const surface = (face.object as THREE.Mesh)
      .material as THREE.MeshStandardMaterial
    expect(surface.transparent).toBe(false)
    expect(surface.emissive.g).toBeGreaterThan(0.15)
    expect(surface.metalness).toBeGreaterThan(0.35)
    expect(surface.roughness).toBeGreaterThanOrEqual(0.2)
    expect(surface.roughness).toBeLessThan(0.4)
  }
)

it.each(["published", "fallback"])(
  "joins both ends of the dining rails to the legs in %s",
  async (variant) => {
    for (const [id, endRatio, level, spread] of [
      ["table-dining", 0.33, 0.29, 0.255],
      ["chair-bench", 0.4, 0.145, 0.302],
    ] as const) {
      const item = catalog.find((entry) => entry.id === id)!
      const model =
        variant === "fallback"
          ? fallback(item)
          : (
              await geometryLoader().parseAsync(
                Uint8Array.from(
                  readFileSync(
                    new URL(`../../../public/models/${id}.glb`, import.meta.url)
                  )
                ).buffer,
                ""
              )
            ).scene
      model.updateMatrixWorld(true)
      const ray = new THREE.Raycaster(
        new THREE.Vector3(),
        new THREE.Vector3(0, -1, 0),
        0,
        0.13
      )
      for (const side of [-1, 1]) {
        const endX = side * endRatio * item.width
        // Trace each end rail continuously from its front leg to the rear leg.
        for (let step = 0; step <= 12; step++) {
          const z = (step / 6 - 1) * spread * item.depth
          ray.ray.origin.set(endX, level + 0.065, z)
          expect(
            ray.intersectObject(model).length,
            `${id} end at ${endX}, ${z}`
          ).toBeGreaterThan(0)
        }
        ray.ray.origin.set(endX * 0.75, level + 0.065, 0)
        expect(ray.intersectObject(model).length).toBeGreaterThan(0)
        ray.ray.origin.z = 0.12 * item.depth
        expect(ray.intersectObject(model)).toHaveLength(0)
      }
      expect(new THREE.Box3().setFromObject(model).max.y).toBeCloseTo(
        modelHeights[id],
        3
      )
    }
  }
)

it.each(["published", "fallback"])(
  "preserves distinct fronts and open space on three entryway pieces in %s",
  async (variant) => {
    const front = (model: THREE.Object3D, x: number, y: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, y, 2),
        new THREE.Vector3(0, 0, -1)
      ).intersectObject(model)[0]

    const cabinet = await fixtureSurface("storage-entry-shoe-cabinet", variant)
    // Both tilt door pulls project toward +Z from the face of their doors.
    expect(front(cabinet.model, 0, 0.405).point.z).toBeGreaterThan(
      front(cabinet.model, 0, 0.32).point.z + 0.01
    )
    expect(front(cabinet.model, 0, 0.825).point.z).toBeGreaterThan(
      front(cabinet.model, 0, 0.72).point.z + 0.01
    )

    const bench = await fixtureSurface("chair-entry-shoe-bench", variant)
    expect(bench.top(0, 0)!.point.y).toBeCloseTo(0.46, 3)
    expect(front(bench.model, 0, 0.245)).toBeUndefined()
    expect(front(bench.model, 0, 0.125).point.z).toBeGreaterThan(0.1)

    const rack = await fixtureSurface("storage-entry-coat-rack", variant)
    expect(rack.top(0.18, 0.18)).toBeUndefined()
    expect(front(rack.model, 0, 1.51).point.z).toBeGreaterThan(0.13)
    expect(front(rack.model, 0, 1.22).point.z).toBeLessThan(0.03)
  }
)
