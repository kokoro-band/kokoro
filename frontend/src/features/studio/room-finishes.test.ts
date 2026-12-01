import { expect, it } from "vite-plus/test"
import { buildRoomModel, draftFromModel } from "./room-builder"
import { finishSelection, roomQuote, roomWallFaces } from "./room-finishes"
import { parseStoredProject } from "./project-validation"
import { sampleProject } from "./data"
import type { RoomModel } from "./types"

const model = buildRoomModel({
  rooms: [
    { id: "a", name: "서재", x: 0, z: 0, width: 2, depth: 3 },
    { id: "b", name: "거실", x: 2, z: 0, width: 3, depth: 3 },
  ],
  wallHeight: 3,
})

it("counts both sides of a shared wall, deducts their door and deducts a window only from its own room", () => {
  const shared = model.walls.find((w) => w.a[0] === 2 && w.b[0] === 2)!
  const outer = model.walls.find((w) => w.a[0] === 0 && w.b[0] === 0)!
  const plan: RoomModel = {
    ...model,
    openings: [
      {
        id: "door",
        wallId: shared.id,
        type: "door",
        from: 0.5,
        to: 1.5,
        bottom: 0,
        top: 2,
      },
      {
        id: "window",
        wallId: outer.id,
        type: "window",
        from: 0.25,
        to: 0.75,
        bottom: 1,
        top: 2,
      },
    ],
  }
  const whole = finishSelection(plan, null, "wallFinish", "sage")
  const edited = finishSelection(whole, 0, "floorFinish", "walnut")
  const left = roomQuote(edited, edited.rooms[0]),
    right = roomQuote(edited, edited.rooms[1])
  expect(left).toMatchObject({
    floorArea: 6,
    wallArea: 27.5,
    openingArea: 2.5,
    total: 631000,
  })
  expect(right).toMatchObject({
    floorArea: 9,
    wallArea: 34,
    openingArea: 2,
    total: 764000,
  })
  const face = (index: number) =>
    roomWallFaces(edited, edited.rooms[index]).find(
      (f) => f.wall.id === shared.id
    )!
  expect(face(0).side).toBe(-face(1).side)
  expect(buildRoomModel(draftFromModel(edited)).rooms).toEqual(edited.rooms)
})

it("preserves legacy defaults and refuses unregistered local room finishes", () => {
  expect(roomQuote(model, model.rooms[0]).floor.name).toBe("내추럴 오크")
  const saved = { ...sampleProject, room: model }
  expect(parseStoredProject(saved).room?.rooms).toEqual(model.rooms)
  const room = {
    ...model,
    rooms: model.rooms.map((r) => ({ ...r, wallFinish: "walnut" })),
  }
  expect(() => parseStoredProject({ ...saved, room })).toThrow()
  expect(finishSelection(model, 0, "wallFinish", "invalid")).toBe(model)
})
