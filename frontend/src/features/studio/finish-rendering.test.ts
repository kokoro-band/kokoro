// @vitest-environment happy-dom
import * as THREE from "three"
import { expect, it, vi } from "vite-plus/test"
import { finishRoom } from "./finish-fixture.test-data"
import { buildRoomGroup } from "./room-geometry"

it.each(["2d", "3d", "vr"] as const)(
  "renders room floor colors in %s",
  (mode) => {
    const canvas = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(null)
    try {
      const group = buildRoomGroup(finishRoom, mode)
      const finishes = group.children.filter(
        (child) => child.userData.finishKind === "floor"
      )
      expect(finishes.map((child) => child.userData.finishId)).toEqual([
        "oak-plank",
        "gray-porcelain",
      ])
      expect(
        finishes.every(
          (child) =>
            child instanceof THREE.Mesh &&
            child.material instanceof THREE.MeshStandardMaterial
        )
      ).toBe(true)
    } finally {
      canvas.mockRestore()
    }
  }
)

it("assigns opposite sides of a shared wall and leaves door and window gaps", () => {
  const canvas = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(null)
  try {
    const group = buildRoomGroup(finishRoom, "3d")
    const surfaces = group.children
      .flatMap((child) => child.children)
      .filter((child) => child.userData.finishKind === "wall")
    for (const [id, side] of [
      ["sage-paint", -1],
      ["white-paint", 1],
    ] as const) {
      const faces = surfaces.filter((face) => face.userData.finishId === id)
      expect(faces).toHaveLength(6)
      expect(faces.every((face) => Math.sign(face.position.z) === side)).toBe(
        true
      )
      const area = faces.reduce(
        (sum, face) =>
          face instanceof THREE.Mesh &&
          face.geometry instanceof THREE.PlaneGeometry
            ? sum +
              face.geometry.parameters.width * face.geometry.parameters.height
            : sum,
        0
      )
      expect(area).toBeCloseTo(7)
    }
  } finally {
    canvas.mockRestore()
  }
})

it("keeps the default floor and walls when rooms have no finish", () => {
  const canvas = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockReturnValue(null)
  try {
    const legacy = {
      ...finishRoom,
      rooms: finishRoom.rooms.map(({ name, polygon }) => ({ name, polygon })),
    }
    const finishes: THREE.Object3D[] = []
    buildRoomGroup(legacy, "3d").traverse((child) => {
      if (child.userData.finishKind) finishes.push(child)
    })
    expect(finishes).toEqual([])
  } finally {
    canvas.mockRestore()
  }
})

it("draws patterns at world scale and disposes textures with their material", () => {
  const context = new Proxy(
    {},
    { get: () => () => ({ width: 10 }), set: () => true }
  )
  const canvas = vi
    .spyOn(HTMLCanvasElement.prototype, "getContext")
    .mockImplementation(() => context as CanvasRenderingContext2D)
  try {
    const group = buildRoomGroup(finishRoom, "3d")
    const oak = group.children.find(
      (child) => child.userData.finishId === "oak-plank"
    )
    if (
      !(oak instanceof THREE.Mesh) ||
      !(oak.material instanceof THREE.MeshStandardMaterial)
    )
      throw new Error("oak floor missing")
    const map = oak.material.map
    if (!map) throw new Error("oak texture missing")
    expect(map.repeat.x).toBeCloseTo(1 / 1.2)
    const dispose = vi.fn()
    map.addEventListener("dispose", dispose)
    oak.material.dispose()
    expect(dispose).toHaveBeenCalledOnce()
  } finally {
    canvas.mockRestore()
  }
})
