// @vitest-environment happy-dom
import * as THREE from "three"
import { expect, it } from "vite-plus/test"
import { buildRoomModel } from "./room-builder"
import { buildRoomGroup } from "./room-geometry"
import { createFinishPicker } from "./scene-finish-drop"

function setup(mode: "2d" | "3d" | "vr", opening?: "door" | "window") {
  const model = buildRoomModel({
    rooms: [
      { id: "left", name: "거실", x: 0, z: 0, width: 4, depth: 4 },
      { id: "right", name: "침실", x: 4, z: 0, width: 4, depth: 4 },
    ],
    wallHeight: 2.4,
  })
  const divider = model.walls.find(
    (wall) => wall.a[0] === 4 && wall.b[0] === 4
  )!
  model.openings = opening
    ? [
        {
          id: "shared-opening",
          wallId: divider.id,
          type: opening,
          from: 1,
          to: 3,
          bottom: opening === "door" ? 0 : 0.8,
          top: 2,
        },
      ]
    : []
  const room = buildRoomGroup(model, mode)
  const furniture = new THREE.Group()
  room.updateMatrixWorld(true)
  const pick = createFinishPicker(model, room, furniture)
  const hit = (x: number, y: number, z: number, dx = 0, dy = -1, dz = 0) =>
    pick(
      new THREE.Raycaster(
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(dx, dy, dz)
      )
    )
  return { hit, furniture }
}

it.each(["2d", "3d"] as const)(
  "picks the visible room floor and rejects a covered spot or outside point in %s",
  (mode) => {
    const { hit, furniture } = setup(mode)
    expect(hit(2, 5, 1)).toEqual({ index: 1, surface: "floorFinish" })
    expect(hit(-2, 5, 1)).toEqual({ index: 0, surface: "floorFinish" })
    expect(hit(6, 5, 1)).toBeNull()
    const table = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1))
    table.position.set(2, 0.5, 1)
    furniture.add(table)
    furniture.updateMatrixWorld(true)
    expect(hit(2, 5, 1)).toBeNull()
  }
)

it("distinguishes the two faces of a shared wall and rejects its top and the outside wall face", () => {
  const { hit } = setup("3d")
  expect(hit(-1, 0.4, 1, 1, 0, 0)).toEqual({ index: 0, surface: "wallFinish" })
  expect(hit(1, 0.4, 1, -1, 0, 0)).toEqual({ index: 1, surface: "wallFinish" })
  expect(hit(0, 5, 1)).toBeNull()
  expect(hit(-6, 0.4, 1, 1, 0, 0)).toBeNull()
})

it.each(["door", "window"] as const)(
  "rejects the %s itself while the adjoining wall remains a finish target",
  (opening) => {
    const { hit } = setup("3d", opening)
    expect(hit(-1, 1.2, 0, 1, 0, 0)).toBeNull()
    expect(hit(-1, 0.4, 1.5, 1, 0, 0)).toEqual({
      index: 0,
      surface: "wallFinish",
    })
  }
)

it("targets a ceiling from inside the corresponding room", () => {
  const { hit } = setup("vr")
  expect(hit(-2, 1.4, 0, 0, 1, 0)).toEqual({
    index: 0,
    surface: "ceilingFinish",
  })
  expect(hit(2, 1.4, 0, 0, 1, 0)).toEqual({
    index: 1,
    surface: "ceilingFinish",
  })
  expect(hit(6, 1.4, 0, 0, 1, 0)).toBeNull()
})
