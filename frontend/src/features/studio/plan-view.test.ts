import * as THREE from "three"
import { expect, it } from "vite-plus/test"
import { catalog } from "./data"
import {
  fitPlanCamera,
  planFurnitureSymbol,
  planLabelAnchor,
} from "./plan-view"

it.each(catalog)(
  "draws $id with the catalog footprint centered on the saved pose",
  (entry) => {
    const placed = {
      ...entry,
      id: "placed",
      catalogId: entry.id,
      x: 0,
      z: 0,
      rotation: 0,
    }
    const symbol = planFurnitureSymbol(placed, entry)
    const bounds = new THREE.Box3().setFromObject(symbol)
    const size = bounds.getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(entry.width, 4)
    expect(size.z).toBeCloseTo(entry.depth, 4)
    expect(size.y).toBeLessThan(0.02)
    const center = bounds.getCenter(new THREE.Vector3())
    expect(center.x).toBeCloseTo(0, 4)
    expect(center.z).toBeCloseTo(0, 4)
  }
)

it.each([0.45, 1, 2.4])(
  "fits the entire home at viewport aspect %s and retains zoom on resize",
  (aspect) => {
    const camera = new THREE.OrthographicCamera()
    fitPlanCamera(camera, 10.4, 6.4, aspect)
    expect(camera.top - camera.bottom).toBeGreaterThan(6.4)
    expect(camera.right - camera.left).toBeGreaterThan(10.4)
    expect(
      (camera.right - camera.left) / (camera.top - camera.bottom)
    ).toBeCloseTo(aspect)
    camera.zoom = 2
    fitPlanCamera(camera, 10.4, 6.4, aspect * 0.8)
    expect(camera.zoom).toBe(2)
  }
)

it("draws the toilet bowl outline, sink basin and front of the refrigerator", () => {
  function surface(id: string, x: number, z: number) {
    const entry = catalog.find((item) => item.id === id)!
    const symbol = planFurnitureSymbol(
      { ...entry, id: "placed", catalogId: id, x: 0, z: 0, rotation: 0 },
      entry
    )
    symbol.updateMatrixWorld(true)
    const hit = new THREE.Raycaster(
      new THREE.Vector3(x, 1, z),
      new THREE.Vector3(0, -1, 0)
    ).intersectObject(symbol)[0]
    return (
      hit &&
      (
        hit.object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
      ).material.color.getHex()
    )
  }
  expect(surface("laundry-drum-washer", 0, 0.2)).not.toBe(
    surface("laundry-drum-washer", 0, -0.1)
  )
  expect(surface("laundry-woven-basket", 0, 0)).not.toBe(
    surface("laundry-woven-basket", 0, 0.16)
  )
  expect(surface("laundry-drying-rack", 0, 0.13)).toBeDefined()
  expect(surface("laundry-drying-rack", 0.035, 0.13)).toBeUndefined()
  expect(surface("bath-slim-vanity", 0.24, 0.05)).not.toBe(
    surface("bath-slim-vanity", 0, 0.05)
  )
  expect(surface("bath-glass-shower", 0.117, -0.259)).not.toBe(
    surface("bath-glass-shower", 0, 0)
  )
  expect(surface("kitchen-induction-base", -0.15, 0)).not.toBe(
    surface("kitchen-induction-base", -0.024, 0)
  )
  expect(surface("kitchen-fridge", -0.224, 0.286)).toBeDefined()
  expect(surface("kitchen-fridge", 0.18, 0.286)).toBeUndefined()
  expect(surface("kitchen-fridge", 0.18, 0.2)).toBeDefined()
  expect(surface("bath-compact-toilet", 0.177, 0.25)).toBeUndefined()
  expect(surface("bath-compact-toilet", 0, 0.21)).toBeDefined()
  expect(surface("kitchen-sink-unit", -0.13, 0.05)).not.toBe(
    surface("kitchen-sink-unit", 0.3, 0.05)
  )
})

it("uses the least obstructed patch when a densely furnished room has no fully clear label box", () => {
  const room = {
    name: "작은 방",
    polygon: [
      [0, 0],
      [3, 0],
      [3, 2],
      [0, 2],
    ] as [number, number][],
  }
  const wardrobe = {
    center: [1.95, 1],
    x: [1, 0],
    z: [0, 1],
    width: 1.05,
    depth: 1,
  } satisfies import("./placement-issues").Box
  const [x, z] = planLabelAnchor(room, [wardrobe], 1.5, 1.3)
  expect(x).toBeCloseTo(0.75)
  expect(z).toBeCloseTo(1)
})

it("selects the chair over a rug in either insertion order and only the painted rug beyond it", () => {
  const entries = ["chair-shell", "rug-round"].map((id) =>
    catalog.find((item) => item.id === id)!
  )
  const [seat, rug] = entries.map((entry) => {
    const group = planFurnitureSymbol(
      { ...entry, id: entry.id, catalogId: entry.id, x: 0, z: 0, rotation: 0 },
      entry
    )
    group.updateMatrixWorld(true)
    group.name = entry.id
    return group
  })
  for (const groups of [
    [seat, rug],
    [rug, seat],
  ]) {
    const pick = (x: number, z: number) =>
      new THREE.Raycaster(
        new THREE.Vector3(x, 1, z),
        new THREE.Vector3(0, -1, 0)
      ).intersectObjects(groups)[0]?.object.parent?.name
    expect(pick(0, 0)).toBe("chair-shell")
    expect(pick(0.61, 0.1)).toBe("rug-round")
    expect(pick(0.56, 0.56)).toBeUndefined()
  }
})
