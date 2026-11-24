import { describe, expect, it } from "vite-plus/test"

import { finishRoom } from "./finish-fixture.test-data"
import {
  finishSnapshot,
  mergeFinishes,
  restoreFinishes,
  sameFinishes,
  roomWallArea,
  withRoomFinish,
} from "./room-finishes"
import { buildRoomModel, draftFromModel, splitRoom } from "./room-builder"
import type { RoomFinish, RoomModel } from "./types"

const legacy: RoomModel = {
  ...finishRoom,
  rooms: finishRoom.rooms.map(({ name, polygon }) => ({ name, polygon })),
}

describe("room finishes", () => {
  it("applies one finish to a single room or to every room", () => {
    const one = withRoomFinish(legacy, 1, "wall", "subway-tile")
    expect(one.rooms.map((room) => room.finish)).toEqual([
      undefined,
      { wall: "subway-tile" },
    ])
    const all = withRoomFinish(one, null, "floor", "walnut-plank")
    expect(all.rooms.map((room) => room.finish)).toEqual([
      { floor: "walnut-plank" },
      { wall: "subway-tile", floor: "walnut-plank" },
    ])
    expect(legacy.rooms[1].finish).toBeUndefined()
  })

  it("keeps the same model when nothing changes and removes empty finishes", () => {
    expect(withRoomFinish(finishRoom, 0, "floor", "oak-plank")).toBe(finishRoom)
    const cleared = withRoomFinish(
      withRoomFinish(finishRoom, 0, "floor", null),
      0,
      "wall",
      null
    )
    expect(cleared.rooms[0]).toEqual({
      name: finishRoom.rooms[0].name,
      polygon: finishRoom.rooms[0].polygon,
    })
  })

  it("restores a snapshot without touching structure changed later", () => {
    const snapshot = finishSnapshot(legacy)
    const changed = {
      ...withRoomFinish(legacy, null, "floor", "oak-plank"),
      wallHeight: 3,
    }
    const restored = restoreFinishes(changed, snapshot)
    expect(restored.wallHeight).toBe(3)
    expect(restored.rooms).toEqual(legacy.rooms)
  })

  it("measures the walls around a room and subtracts its doors and windows", () => {
    // 4 m × 2 m room, 2.5 m high: 12 m × 2.5 m − door 1×2 − window 1×1.
    expect(roomWallArea(finishRoom, 0)).toBeCloseTo(27)
    expect(roomWallArea(finishRoom, 1)).toBeCloseTo(27)
    const noOpenings = { ...finishRoom, openings: [] }
    expect(roomWallArea(noOpenings, 0)).toBeCloseTo(30)
  })
})

it("preserves the room finish when its structure is rebuilt or divided", () => {
  const draft = draftFromModel(finishRoom)
  expect(buildRoomModel(draft).rooms.map((room) => room.finish)).toEqual(
    finishRoom.rooms.map((room) => room.finish)
  )
  const divided = splitRoom(draft, draft.rooms[0].id, "vertical", 2)
  expect(buildRoomModel(divided).rooms.map((room) => room.finish)).toEqual([
    finishRoom.rooms[0].finish,
    finishRoom.rooms[0].finish,
    finishRoom.rooms[1].finish,
  ])
})

describe("finish merging", () => {
  const model = buildRoomModel({
    rooms: [
      { id: "a", name: "거실", x: 0, z: 0, width: 4, depth: 4 },
      { id: "b", name: "침실", x: 4, z: 0, width: 3, depth: 4 },
    ],
    wallHeight: 2.4,
  })
  const withFinish = (finish?: RoomFinish) => ({
    ...model,
    rooms: model.rooms.map((room, index) =>
      index === 0 && finish ? { ...room, finish } : room
    ),
  })

  it("keeps finish changes saved elsewhere and adds only the fields I changed", () => {
    const base = withFinish(undefined)
    const latest = {
      ...withFinish({ wall: "sage-paint" }),
      rooms: withFinish({ wall: "sage-paint" }).rooms.map((room, index) =>
        index === 1 ? { ...room, name: "서재" } : room
      ),
    }
    const mine = withFinish({ floor: "oak-plank" })
    const merged = mergeFinishes(base, mine, latest)!
    expect(merged.rooms[0].finish).toEqual({
      floor: "oak-plank",
      wall: "sage-paint",
    })
    expect(merged.rooms[1].name).toBe("서재")
  })

  it("refuses when a changed room no longer matches", () => {
    const moved = {
      ...model,
      rooms: [
        { ...model.rooms[0], polygon: model.rooms[1].polygon },
        model.rooms[1],
      ],
    }
    expect(
      mergeFinishes(model, withFinish({ floor: "oak-plank" }), moved)
    ).toBeNull()
    expect(
      mergeFinishes(model, withFinish({ floor: "oak-plank" }), {
        ...model,
        rooms: [model.rooms[0]],
      })
    ).toBeNull()
  })

  it("compares finishes by value regardless of key order", () => {
    expect(
      sameFinishes(
        withFinish({ floor: "oak-plank", wall: "sage-paint" }),
        withFinish({ wall: "sage-paint", floor: "oak-plank" })
      )
    ).toBe(true)
    expect(sameFinishes(withFinish({}), withFinish(undefined))).toBe(true)
    expect(sameFinishes(withFinish({ floor: "oak-plank" }), model)).toBe(false)
  })

  it("lays my finish change onto my structure draft", () => {
    const base = withFinish({ wall: "sage-paint" })
    const mine = withFinish({ wall: "sage-paint", floor: "oak-plank" })
    const draft = {
      ...base,
      rooms: base.rooms.map((room, index) =>
        index === 0 ? { ...room, name: "서재" } : room
      ),
    }
    const merged = mergeFinishes(base, mine, base, draft)!
    expect(merged.rooms[0]).toMatchObject({
      name: "서재",
      finish: { floor: "oak-plank", wall: "sage-paint" },
    })
  })

  it("refuses to lay a finish on a draft room that moved", () => {
    const base = withFinish(undefined)
    const mine = withFinish({ floor: "oak-plank" })
    const draft = {
      ...model,
      rooms: [model.rooms[1], { ...model.rooms[0], name: "서재" }],
    }
    expect(mergeFinishes(base, mine, base, draft)).toBeNull()
  })

  it("does not give a replaced draft room the finish of the room it replaced", () => {
    const base = {
      ...model,
      rooms: [
        model.rooms[0],
        { ...model.rooms[1], finish: { wall: "sage-paint" } },
      ],
    }
    const mine = {
      ...base,
      rooms: [
        { ...model.rooms[0], finish: { floor: "oak-plank" } },
        base.rooms[1],
      ],
    }
    const office = {
      name: "사무실",
      polygon: model.rooms[1].polygon.map(
        ([x, z]) => [x, z + 0.5] as [number, number]
      ),
    }
    const draft = { ...model, rooms: [model.rooms[0], office] }
    const merged = mergeFinishes(base, mine, base, draft)!
    expect(merged.rooms[0].finish).toEqual({ floor: "oak-plank" })
    expect(merged.rooms[1].finish).toBeUndefined()
  })
})
