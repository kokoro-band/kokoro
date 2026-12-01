// @vitest-environment happy-dom
import * as THREE from "three"
import { describe, expect, it, vi } from "vite-plus/test"

import {
  animateDoors,
  buildDimensionRoom,
  buildRoomGroup,
  setManualDoorStates,
  updatePlanLabels,
  updateFocusedRoomWalls,
  type DoorState,
} from "./room-geometry"
import { sampleProject } from "./data"
import { createFinishPicker } from "./scene-finish-drop"
import { footprint, overlaps } from "./placement-issues"
import { sampleRoom } from "./sample-room"
import type { RoomModel, ViewMode } from "./types"

function roomWithDoor(a: [number, number], b: [number, number]): RoomModel {
  return {
    version: 2,
    unit: "m",
    wallHeight: 2.4,
    bounds: { width: 4, depth: 4 },
    outline: [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
    walls: [{ id: "w", a, b, thickness: 0.12 }],
    openings: [
      {
        id: "door",
        wallId: "w",
        type: "door",
        from: 1,
        to: 2,
        bottom: 0,
        top: 2.1,
      },
    ],
    rooms: [],
  }
}

function leafSide(model: RoomModel, mode: ViewMode) {
  const group = buildRoomGroup(model, mode)
  const doors = group.userData.doors as DoorState[]
  const door = doors[0]
  if (mode !== "vr") {
    setManualDoorStates(doors, { door: true })
    animateDoors(doors, null, 1)
  }
  group.updateMatrixWorld(true)
  const leaf = door.hinge.getWorldPosition(new THREE.Vector3())
  const tip = door.hinge.localToWorld(new THREE.Vector3(0.5, 0, 0))
  const wall = model.walls[0]
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
  const planSide = {
    x: -(wall.b[1] - wall.a[1]) / length,
    z: (wall.b[0] - wall.a[0]) / length,
  }
  return (tip.x - leaf.x) * planSide.x + (tip.z - leaf.z) * planSide.z
}

describe("manual door swing direction", () => {
  it("opens to the same side the structure editor draws the swing", () => {
    expect(leafSide(roomWithDoor([0, 2], [4, 2]), "3d")).toBeGreaterThan(0)
  })

  it("follows the drawn side when the wall runs the other way", () => {
    expect(leafSide(roomWithDoor([4, 2], [0, 2]), "3d")).toBeGreaterThan(0)
  })

  it("follows the drawn side on a vertical wall", () => {
    expect(leafSide(roomWithDoor([2, 0], [2, 4]), "2d")).toBeGreaterThan(0)
  })

  it("stays closed when entering VR", () => {
    expect(Math.abs(leafSide(roomWithDoor([0, 2], [4, 2]), "vr"))).toBeLessThan(
      1e-6
    )
  })
})

describe("whole-house 3D presentation", () => {
  const plan = { ...sampleRoom, rooms: [] }

  it("lowers the exterior wall facing the opening camera and keeps the opposite wall tall", () => {
    const room = buildRoomGroup(plan, "3d", undefined, { overview: true })
    expect(new THREE.Box3().setFromObject(room).max.y).toBeCloseTo(
      plan.wallHeight
    )
    const wallHeight = (id: string) =>
      new THREE.Box3().setFromObject(room.getObjectByName(id)!).max.y
    expect(wallHeight("ext-bottom")).toBeCloseTo(0.74)
    expect(wallHeight("ext-top")).toBeCloseTo(sampleRoom.wallHeight)
    const focused = buildRoomGroup(plan, "3d")
    const focusedWall = focused.getObjectByName("ext-bottom")!
    expect(new THREE.Box3().setFromObject(focusedWall).max.y).toBeCloseTo(0.74)
    const vr = buildRoomGroup(plan, "vr")
    const vrWall = vr.getObjectByName("ext-bottom")!
    expect(new THREE.Box3().setFromObject(vrWall).max.y).toBeCloseTo(
      sampleRoom.wallHeight
    )
  })

  it("lets VR walls occlude room labels at a readable physical size", () => {
    using context = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
    context.mockReturnValue({
      measureText: () => ({ width: 80 }),
      beginPath() {},
      roundRect() {},
      fill() {},
      fillText() {},
      strokeText() {},
    } as unknown as CanvasRenderingContext2D)
    const labelsFor = (mode: ViewMode) =>
      buildRoomGroup(sampleRoom, mode, undefined, {
        overview: mode === "3d",
      }).children.filter(
        (object): object is THREE.Sprite => object instanceof THREE.Sprite
      )
    const desktop = labelsFor("3d")
    const vr = labelsFor("vr")
    expect(labelsFor("2d").every((label) => label.visible)).toBe(true)
    expect(
      desktop.every(
        (label) => label.visible && label.userData.overviewRoomArea > 0
      )
    ).toBe(true)
    expect(vr.every((label) => !label.visible)).toBe(true)
    expect(vr.length).toBe(sampleRoom.rooms.length)
    expect(desktop.every((label) => !label.material.depthTest)).toBe(true)
    for (const label of vr) {
      expect(label.material.depthTest).toBe(true)
      expect(label.scale.y).toBeCloseTo(0.15)
      expect(label.userData.overviewRoomArea).toBeUndefined()
    }
  })

  it("starts with a hidden 3D grid whose segments stay inside the floor outline", () => {
    const room = buildRoomGroup(plan, "3d", undefined, { overview: true })
    const grid = room.getObjectByName("placement-grid") as THREE.LineSegments
    expect(grid.visible).toBe(false)
    const positions = grid.geometry.getAttribute("position")
    expect(positions.count).toBeGreaterThan(0)
    for (let i = 0; i < positions.count; i += 2) {
      const x = (positions.getX(i) + positions.getX(i + 1)) / 2 + 5.2
      const z = (positions.getZ(i) + positions.getZ(i + 1)) / 2 + 3.2
      expect(x > 7.9 && z > 3.4).toBe(false)
      expect(x > 6.4 && z > 5).toBe(false)
    }
    expect(
      buildRoomGroup(plan, "vr").getObjectByName("placement-grid")
    ).toBeUndefined()
  })
})

describe("architectural plan", () => {
  it("shows windows above the cut and the swing of closed doors while keeping the placement grid hidden", () => {
    const room = buildRoomGroup({ ...sampleRoom, rooms: [] }, "2d")
    const grid = room.getObjectByName("placement-grid")!
    expect(grid.visible).toBe(false)
    const windows = sampleRoom.openings.filter(
      (opening) => opening.type === "window"
    )
    for (const window of windows) {
      const frame = room.getObjectByName(window.id)!
      expect(frame, window.id).toBeDefined()
      const extent = new THREE.Box3()
        .setFromObject(frame)
        .getSize(new THREE.Vector3())
      expect(Math.max(extent.x, extent.z)).toBeCloseTo(
        window.to - window.from,
        2
      )
    }
    for (const door of room.userData.doors as DoorState[]) {
      expect(door.hinge.rotation.y).toBe(0)
      const swing = door.local.getObjectByName("door-swing")
      expect(swing).toBeInstanceOf(THREE.Line)
      expect(
        new THREE.Box3().setFromObject(swing!).getSize(new THREE.Vector3()).z
      ).toBeGreaterThan(0.3)
    }
  })

  it("puts room labels on free floor when the center is occupied", () => {
    using context = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
    context.mockReturnValue({
      measureText: () => ({ width: 80 }),
      beginPath() {},
      roundRect() {},
      fill() {},
      fillText() {},
      strokeText() {},
    } as unknown as CanvasRenderingContext2D)
    const bedroom = sampleRoom.rooms.find((room) => room.name === "안방")!
    const bed = {
      ...sampleProject.furniture.find(
        (item) => item.catalogId === "bed-linen"
      )!,
      x: 1.6,
      z: 4.7,
    }
    const model = { ...sampleRoom, rooms: [bedroom] }
    const scene = buildRoomGroup(model, "2d")
    updatePlanLabels(scene, model, [bed])
    const label = scene.children.find((obj) => obj instanceof THREE.Sprite)!
    expect(
      overlaps(footprint(bed)!, {
        center: [
          label.position.x + sampleRoom.bounds.width / 2,
          label.position.z + sampleRoom.bounds.depth / 2,
        ],
        x: [1, 0],
        z: [0, 1],
        width: label.scale.x / 2,
        depth: label.scale.y / 2,
      })
    ).toBe(false)
    const shifted = label.position.clone()
    updatePlanLabels(scene, model, [])
    expect(label.position.distanceTo(shifted)).toBeGreaterThan(0.2)
  })

  it("keeps two readable text lines inside the room when fitting a long plan, zooming and resizing", () => {
    using context = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
    context.mockReturnValue({
      measureText: () => ({ width: 152 }),
      fillText() {},
      strokeText() {},
    } as unknown as CanvasRenderingContext2D)
    const model = roomWithDoor([0, 0], [4, 0])
    model.rooms = [{ name: "거실", polygon: model.outline }]
    const scene = buildRoomGroup(model, "2d")
    const sprite = scene.children.find(
      (object): object is THREE.Sprite => object instanceof THREE.Sprite
    )!
    const texture = sprite.material.map
    for (const metresPerCssPixel of [0.045, 0.028, 0.012, 0.006]) {
      updatePlanLabels(scene, model, [], metresPerCssPixel)
      const height = sprite.scale.y / metresPerCssPixel
      expect((height * 14) / 28).toBeGreaterThanOrEqual(14)
      expect((height * 12) / 28).toBeGreaterThanOrEqual(11)
      expect(height).toBeLessThanOrEqual(38)
      expect(sprite.position.x).toBeCloseTo(0)
      expect(sprite.position.z).toBeCloseTo(0)
      expect(sprite.material.map).toBe(texture)
    }
  })

  it("labels the room name and floor area in square meters", () => {
    const texts: string[] = []
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      measureText: () => ({ width: 80 }),
      beginPath() {},
      roundRect() {},
      fill() {},
      strokeText() {},
      fillText(text: string) {
        texts.push(text)
      },
    } as unknown as CanvasRenderingContext2D)
    try {
      buildRoomGroup(sampleRoom, "2d")
      expect(texts).toContain("안방")
      expect(texts).toContain("10.9 m²")
    } finally {
      vi.restoreAllMocks()
    }
  })
})

it.each(["2d", "3d", "vr"] as const)(
  "uses saved dimensions for a %s scene without structural geometry",
  (mode) => {
    const dimensions = { width: 9.2, depth: 3.8, height: 3.2 }
    const shell = buildDimensionRoom(mode, dimensions)
    const size = new THREE.Box3()
      .setFromObject(shell.getObjectByName("room-floor")!)
      .getSize(new THREE.Vector3())
    expect(size.x).toBeCloseTo(dimensions.width)
    expect(size.z).toBeCloseTo(dimensions.depth)
    if (mode !== "2d")
      expect(new THREE.Box3().setFromObject(shell).max.y).toBeCloseTo(
        dimensions.height
      )
  }
)

it.each(["2d", "3d", "vr"] as const)(
  "renders each room's selected floor and interior wall in %s",
  (mode) => {
    const model = structuredClone(sampleRoom)
    Object.assign(model.rooms[0], { floorFinish: "walnut", wallFinish: "sage" })
    const group = buildRoomGroup(model, mode)
    const tags: string[] = []
    group.traverse((object) => {
      if (object instanceof THREE.Mesh && object.userData.finishId) {
        const color = (
          object.material as THREE.MeshStandardMaterial
        ).color.getHexString()
        tags.push(`${object.userData.finishId}:${color}`)
      }
    })
    expect(tags).toContain("walnut:956a4d")
    expect(tags).toContain("sage:91a68d")
  }
)

it.each(["2d", "3d", "vr"] as const)(
  "renders the source walnut without substituting the studio walnut in %s",
  (mode) => {
    const model = structuredClone(sampleRoom)
    model.rooms[0].finish = { floor: "walnut-plank", wall: "sage-paint" }
    const group = buildRoomGroup(model, mode)
    const floor = group.children.find(
      (item) => item.userData.finishId === "walnut-plank"
    ) as THREE.Mesh
    expect(
      (floor.material as THREE.MeshStandardMaterial).color.getHexString()
    ).toBe("6f4d36")
    expect(
      group.children.some((item) => item.userData.finishId === "sage-paint")
    ).toBe(true)
    if (mode !== "2d")
      expect((floor.material as THREE.MeshStandardMaterial).roughness).toBe(
        0.58
      )
  }
)

describe("meter-scale floor patterns", () => {
  it.each(["2d", "3d", "vr"] as const)(
    "keeps the same wood and tile maps and world UVs in %s",
    (mode) => {
      const plan = structuredClone(sampleRoom)
      plan.rooms[1].floorFinish = "walnut"
      plan.rooms[2].floorFinish = "stone"
      const floorMaps = new Map(
        ["oak", "walnut", "stone"].map((id) => [id, new THREE.Texture()])
      )
      const scene = buildRoomGroup(plan, mode, undefined, { floorMaps })
      const seen = new Set<string>()
      scene.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        const id =
          object.name === "room-floor" ? "oak" : object.userData.finishId
        if (!floorMaps.has(id)) return
        seen.add(id)
        const material = Array.isArray(object.material)
          ? object.material[0]
          : object.material
        expect(material.map).toBe(floorMaps.get(id))
        const position = object.geometry.getAttribute("position")
        const uv = object.geometry.getAttribute("uv")
        // Shape and ExtrudeGeometry top faces use meter-space XY before rotation to the floor.
        expect(uv.getX(0)).toBeCloseTo(position.getX(0))
        expect(uv.getY(0)).toBeCloseTo(position.getY(0))
      })
      expect([...seen].sort()).toEqual(["oak", "stone", "walnut"])
    }
  )
})

describe("the orbit view inside a selected room", () => {
  const bath = sampleRoom.rooms.find((room) => room.name === "화장실")!
  const model = {
    ...sampleRoom,
    rooms: sampleRoom.rooms.map((room) =>
      room === bath ? { ...room, wallFinish: "sage" as const } : room
    ),
  }
  function hitAt(group: THREE.Group, x: number, z: number) {
    group.updateMatrixWorld(true)
    const mesh = group.children
      .flatMap((child) => child.children)
      .filter((n) => n.userData.finishWall)
    return new THREE.Raycaster(
      new THREE.Vector3(
        x - model.bounds.width / 2,
        4,
        z - model.bounds.depth / 2
      ),
      new THREE.Vector3(0, -1, 0)
    ).intersectObjects(mesh, false)[0]?.point.y
  }
  it("reveals the washbasin behind both near partitions and retains the rear bath window", () => {
    const room = buildRoomGroup(model, "3d", undefined, { focusRoom: bath })
    expect(hitAt(room, 7.9, 1)).toBeLessThan(0.4)
    expect(hitAt(room, 6.52, 2.2)).toBeLessThan(0.4)
    expect(hitAt(room, 6.4, 0.9)).toBeCloseTo(model.wallHeight)
    expect(hitAt(room, 7.13, 0)).toBeCloseTo(model.wallHeight)
    // The same long partition continues past this bathroom into the hall.
    expect(hitAt(room, 7.9, 2.31)).toBeCloseTo(model.wallHeight)
  })
  it("restores the hinged door, handles and painted lintel when orbiting behind the bathroom", () => {
    const room = buildRoomGroup(model, "3d", undefined, {
      focusRoom: bath,
      floorMaps: new Map([["door-oak", new THREE.Texture()]]),
    })
    const picker = createFinishPicker(model, room, new THREE.Group())
    const doors = room.userData.doors as DoorState[]
    const door = doors.find((d) => d.id === "door-bath")!
    setManualDoorStates(doors, { "door-bath": true })
    animateDoors(doors, null, 1)
    const angle = door.hinge.rotation.y
    const visibleHandles = () =>
      door.hinge.children.filter(
        (n) =>
          n instanceof THREE.Mesh &&
          !(n.geometry instanceof THREE.BoxGeometry) &&
          n.visible
      ).length
    const grainLength = () => {
      const leaf = door.hinge.children.find(
        (n) =>
          n instanceof THREE.Mesh && n.geometry instanceof THREE.BoxGeometry
      ) as THREE.Mesh
      const normal = leaf.geometry.getAttribute("normal"),
        uv = leaf.geometry.getAttribute("uv")
      const front = Array.from({ length: uv.count }, (_, i) => i)
        .filter((i) => normal.getZ(i) > 0.9)
        .map((i) => uv.getY(i))
      return Math.max(...front) - Math.min(...front)
    }
    expect(grainLength()).toBeCloseTo(0.28)
    expect(visibleHandles()).toBe(0)
    updateFocusedRoomWalls(room, new THREE.Vector3(-8, 8, -8))
    room.updateMatrixWorld(true)
    expect(hitAt(room, 7.9, 1)).toBeCloseTo(model.wallHeight)
    expect(hitAt(room, 6.4, 0.9)).toBeLessThan(0.4)
    expect(door.hinge.rotation.y).toBe(angle)
    expect(visibleHandles()).toBe(2)
    expect(grainLength()).toBeCloseTo(2.05)
    const interiorLintel = new THREE.Raycaster(
      new THREE.Vector3(
        7.125 - model.bounds.width / 2,
        2.25,
        1.8 - model.bounds.depth / 2
      ),
      new THREE.Vector3(0, 0, 1)
    )
    expect(picker(interiorLintel)).toEqual({
      index: model.rooms.findIndex((r) => r.name === "화장실"),
      surface: "wallFinish",
    })
    updateFocusedRoomWalls(room, new THREE.Vector3(8, 8, 8))
    room.updateMatrixWorld(true)
    expect(hitAt(room, 7.9, 1)).toBeLessThan(0.4)
    expect(picker(interiorLintel)).not.toEqual({
      index: model.rooms.findIndex((r) => r.name === "화장실"),
      surface: "wallFinish",
    })
    expect(visibleHandles()).toBe(0)
    expect(door.hinge.rotation.y).toBe(angle)
  })
})

it("shows painted ceilings over the right room in interior views while keeping the plan and cutaway clear", () => {
  const outline: RoomModel["outline"] = [
    [0, 0],
    [4, 0],
    [4, 3],
    [0, 3],
  ]
  const model: RoomModel = {
    ...sampleRoom,
    outline,
    bounds: { width: 4, depth: 3 },
    walls: [],
    openings: [],
    rooms: [
      {
        name: "서재",
        polygon: [
          [0, 0],
          [2, 0],
          [2, 3],
          [0, 3],
        ],
        ceilingFinish: "ceiling-mist",
      },
      {
        name: "거실",
        polygon: [
          [2, 0],
          [4, 0],
          [4, 3],
          [2, 3],
        ],
      },
    ],
  }
  const ceilingAt = (mode: ViewMode, x: number) => {
    const group = buildRoomGroup(model, mode)
    group.updateMatrixWorld(true)
    const ray = new THREE.Raycaster(
      new THREE.Vector3(x, 1.4, 0),
      new THREE.Vector3(0, 1, 0)
    )
    const hit = ray
      .intersectObjects(group.children, true)
      .find(({ object }) => object instanceof THREE.Mesh)
    return (
      hit &&
      (
        hit.object as THREE.Mesh<
          THREE.BufferGeometry,
          THREE.MeshStandardMaterial
        >
      ).material.color.getHexString()
    )
  }
  expect(ceilingAt("vr", -1)).toBe("c4d0c8")
  expect(ceilingAt("vr", 1)).toBe("f4f2ec")
  expect(ceilingAt("2d", -1)).toBeUndefined()
  expect(ceilingAt("3d", -1)).toBeUndefined()
})
