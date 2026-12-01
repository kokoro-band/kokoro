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

it("reopens the original catalog price and preserves it through a neighboring edit and plan rebuild", () => {
  const imported = { ...model.rooms[0], finish: { floor: "walnut-plank" } }
  const native = { ...model.rooms[1], floorFinish: "walnut" }
  const project = {
    ...sampleProject,
    room: { ...model, rooms: [imported, native] },
  }
  const loaded = parseStoredProject(project).room!
  expect(roomQuote(loaded, loaded.rooms[0])).toMatchObject({
    floor: { name: "강마루 월넛", price: 92000 },
    floorCost: 552000,
    wallCost: 0,
  })
  expect(roomQuote(loaded, loaded.rooms[1]).floor.price).toBe(41000)
  const saved = finishSelection(loaded, 1, "wallFinish", "sage")
  expect(buildRoomModel(draftFromModel(saved)).rooms[0]).toEqual(imported)
  expect(
    parseStoredProject({ ...project, room: saved }).room!.rooms[0]
  ).toEqual(imported)
  const changed = finishSelection(saved, 0, "floorFinish", "oak")
  expect(roomQuote(changed, changed.rooms[0])).toMatchObject({
    floorCost: 192000,
    wallCost: 0,
  })
  expect(changed.rooms[1]).toEqual(saved.rooms[1])
})

it("refuses wrong-slot and conflicting saved materials without replacing them", () => {
  for (const fields of [
    { finish: { wall: "walnut-plank" } },
    { finish: { floor: "unknown" } },
    { finish: { floor: "walnut-plank" }, floorFinish: "oak" },
  ]) {
    const room = { ...model, rooms: [{ ...model.rooms[0], ...fields }] }
    expect(() => parseStoredProject({ ...sampleProject, room })).toThrow()
  }
})

it("keeps unselected source rooms out of an old quote when another room is edited", () => {
  const room = {
    ...model,
    rooms: [
      { ...model.rooms[0], finish: { floor: "walnut-plank" } },
      model.rooms[1],
    ],
  }
  const restored = parseStoredProject({ ...sampleProject, room }).room!
  const after = finishSelection(restored, 0, "wallFinish", "sage")
  expect(roomQuote(after, after.rooms[1]).total).toBe(0)
})

it("retains the original two-decimal quantities and labeled perimeter even without structural wall segments", () => {
  const room = {
    ...model.rooms[0],
    polygon: [
      [0, 0],
      [2.013, 0],
      [2.013, 3],
      [0, 3],
    ] as typeof model.outline,
    finish: { floor: "walnut-plank", wall: "sage-paint" },
  }
  expect(
    roomQuote({ ...model, rooms: [room], walls: [], openings: [] }, room)
  ).toMatchObject({
    floorCost: 555680,
    wallCost: 661760,
    wall: { price: 22000 },
  })
})

it("keeps the current native wall price when a source floor material is applied to it", () => {
  const native = structuredClone(model)
  const before = roomQuote(native, native.rooms[0])
  const changed = finishSelection(native, 0, "floorFinish", "walnut-plank")
  const stored = parseStoredProject({ ...sampleProject, room: changed }).room!
  expect(roomQuote(stored, stored.rooms[0]).floor.price).toBe(92000)
  expect(roomQuote(stored, stored.rooms[0]).wallCost).toBe(before.wallCost)
  expect(roomQuote(stored, stored.rooms[1])).toEqual(
    roomQuote(native, native.rooms[1])
  )
})

it("quotes ceiling paint only for the chosen room and preserves it when reopening or editing the structure", () => {
  const initial = roomQuote(model, model.rooms[0]).total
  const painted = finishSelection(model, 0, "ceilingFinish", "ceiling-mist")
  expect(painted.rooms[0].ceilingFinish).toBe("ceiling-mist")
  expect(painted.rooms[1]).toBe(model.rooms[1])
  expect(roomQuote(painted, painted.rooms[0])).toMatchObject({
    ceilingCost: 66000,
    total: initial + 66000,
  })
  expect(buildRoomModel(draftFromModel(painted)).rooms).toEqual(painted.rooms)
  expect(
    parseStoredProject({ ...sampleProject, room: painted }).room?.rooms
  ).toEqual(painted.rooms)
  const reset = finishSelection(painted, 0, "ceilingFinish", "original")
  expect(reset.rooms).toEqual(model.rooms)
  const invalid = {
    ...model,
    rooms: [{ ...model.rooms[0], ceilingFinish: "walnut" }],
  }
  expect(() =>
    parseStoredProject({ ...sampleProject, room: invalid })
  ).toThrow()
})
