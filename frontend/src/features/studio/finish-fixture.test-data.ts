import type { RoomModel } from "./types"

export const finishRoom = {
  version: 2,
  unit: "m",
  bounds: { width: 4, depth: 4 },
  wallHeight: 2.5,
  outline: [
    [0, 0],
    [4, 0],
    [4, 4],
    [0, 4],
  ],
  walls: [{ id: "shared", a: [0, 2], b: [4, 2], thickness: 0.12 }],
  openings: [
    {
      id: "door",
      wallId: "shared",
      type: "door",
      from: 1,
      to: 2,
      bottom: 0,
      top: 2,
    },
    {
      id: "window",
      wallId: "shared",
      type: "window",
      from: 2.5,
      to: 3.5,
      bottom: 1,
      top: 2,
    },
  ],
  rooms: [
    {
      name: "북쪽 방",
      polygon: [
        [0, 0],
        [4, 0],
        [4, 2],
        [0, 2],
      ],
      finish: { floor: "oak-plank", wall: "sage-paint" },
    },
    {
      name: "남쪽 방",
      polygon: [
        [0, 2],
        [4, 2],
        [4, 4],
        [0, 4],
      ],
      finish: { floor: "gray-porcelain", wall: "white-paint" },
    },
  ],
} satisfies Omit<RoomModel, "rooms"> & {
  rooms: (RoomModel["rooms"][number] & {
    finish: { floor: string; wall: string }
  })[]
}
