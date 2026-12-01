import {
  addOpening,
  buildRoomModel,
  clampArea,
  pyeongToSquareMeters,
  round,
  sideLine,
  snapToGrid,
  tracedPlanPreset,
  type Notch,
  type RoomDraft,
  type RoomRect,
  type RoomSide,
} from "./room-builder"
import { minOpeningWidth } from "./structure-editing"
import type { Opening } from "./types"

// Pixel coordinates refer to the distributed, cropped LH image.
type Space = {
  name: string
  box: [left: number, top: number, right: number, bottom: number]
  notch?: Notch
  floorFinish?: RoomRect["floorFinish"]
  openSides?: RoomSide[]
  openings?: [
    side: RoomSide,
    center: number,
    width: number,
    type: Opening["type"],
  ][]
}
export type TracedFloorPlan = {
  width: number
  height: number
  note?: string
  spaces: Space[]
}
export const galmae74Trace: TracedFloorPlan = {
  width: 897,
  height: 697,
  spaces: [
    {
      name: "거실",
      box: [383, 317, 605, 587],
      openings: [["south", 489, 148, "window"]],
    },
    {
      name: "주방/식당",
      box: [419, 92, 560, 317],
      openSides: ["south"],
      openings: [["north", 505, 54, "window"]],
    },
    {
      name: "침실 1",
      box: [605, 332, 783, 521],
      openings: [["west", 357, 43, "door"]],
    },
    {
      name: "침실 2",
      box: [103, 383, 252, 587],
      openings: [
        ["north", 226, 38, "door"],
        ["south", 177, 102, "window"],
      ],
    },
    {
      name: "침실 3",
      box: [252, 383, 383, 587],
      openings: [
        ["north", 356, 39, "door"],
        ["south", 308, 96, "window"],
      ],
    },
    {
      name: "공용욕실",
      floorFinish: "stone",
      box: [103, 265, 198, 383],
      openings: [["east", 358, 36, "door"]],
    },
    {
      name: "부부욕실",
      floorFinish: "stone",
      box: [605, 217, 694, 332],
      openings: [["south", 636, 40, "door"]],
    },
    { name: "드레스룸", box: [694, 165, 783, 332], openSides: ["south"] },
    {
      name: "현관",
      floorFinish: "stone",
      box: [198, 218, 306, 317],
      openSides: ["south"],
      openings: [["north", 247, 46, "door"]],
    },
    {
      name: "팬트리",
      box: [306, 170, 419, 317],
      openings: [["south", 363, 44, "door"]],
    },
    { name: "복도", box: [198, 317, 383, 383], openSides: ["east"] },
  ],
}

export function traceFloorPlan(
  trace: TracedFloorPlan,
  image: { width: number; height: number },
  area: number
) {
  const areaPyeong = clampArea(area)
  const pixelArea = trace.spaces.reduce(
    (sum, { box: [x, y, right, bottom], notch }) =>
      sum +
      (right - x) * (bottom - y) -
      (notch ? notch.width * notch.depth : 0),
    0
  )
  const scale = Math.sqrt(pyeongToSquareMeters(areaPyeong) / pixelArea)
  const left = Math.min(...trace.spaces.map((s) => s.box[0]))
  const top = Math.min(...trace.spaces.map((s) => s.box[1]))
  const x = (pixel: number) => snapToGrid((pixel - left) * scale)
  const z = (pixel: number) => snapToGrid((pixel - top) * scale)
  const rooms: RoomRect[] = trace.spaces.map(
    ({ box, name, notch, floorFinish, openSides }, i) => {
      const [left, top, right, bottom] = box
      const room: RoomRect = {
        id: `room-${i + 1}`,
        name,
        x: x(left),
        z: z(top),
        width: round(x(right) - x(left)),
        depth: round(z(bottom) - z(top)),
        ...(floorFinish && { floorFinish }),
        ...(openSides && { openSides }),
      }
      if (notch) {
        room.notch = {
          corner: notch.corner,
          width: round(
            notch.corner.endsWith("w")
              ? x(left + notch.width) - x(left)
              : x(right) - x(right - notch.width)
          ),
          depth: round(
            notch.corner.startsWith("n")
              ? z(top + notch.depth) - z(top)
              : z(bottom) - z(bottom - notch.depth)
          ),
        }
      }
      return room
    }
  )
  const draft: RoomDraft = {
    rooms,
    wallHeight: 2.4,
    source: { areaPyeong, roomCount: rooms.length, preset: tracedPlanPreset },
  }
  let model = buildRoomModel(draft)
  for (const [i, space] of trace.spaces.entries()) {
    for (const [side, center, width, type] of space.openings ?? []) {
      const { axis, fixed } = sideLine(rooms[i], side)
      const cross = 1 - axis
      const at = axis === 0 ? (center - left) * scale : (center - top) * scale
      const wall = model.walls.find(
        ({ a, b }) =>
          a[cross] === fixed &&
          b[cross] === fixed &&
          Math.min(a[axis], b[axis]) <= at &&
          Math.max(a[axis], b[axis]) >= at
      )
      if (wall)
        model = addOpening(
          model,
          wall.id,
          type,
          Math.abs(at - wall.a[axis]),
          Math.max(minOpeningWidth, width * scale)
        )
    }
  }
  const regions = trace.spaces.map(({ box: [x, y, right, bottom] }) => ({
    x: (x * image.width) / trace.width,
    y: (y * image.height) / trace.height,
    width: ((right - x) * image.width) / trace.width,
    height: ((bottom - y) * image.height) / trace.height,
  }))
  return { draft: { ...draft, initialOpenings: model.openings }, regions }
}
