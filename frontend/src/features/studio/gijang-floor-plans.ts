import type { TracedFloorPlan } from "./traced-floor-plan"

const gijangNote =
  "침실 2와 3이 나뉜 기본형이에요. 발코니와 실외기실은 제외했어요."

export const gijang55Trace: TracedFloorPlan = {
  width: 850,
  height: 787,
  note: gijangNote,
  spaces: [
    {
      name: "거실",
      box: [368, 358, 545, 574],
      openings: [["south", 455, 119, "window"]],
    },
    {
      name: "주방/식당",
      box: [368, 198, 545, 358],
      openings: [["north", 472, 51, "window"]],
      openSides: ["south"],
    },
    {
      name: "침실 1",
      box: [545, 358, 714, 509],
      openings: [
        ["west", 382, 43, "door"],
        ["south", 590, 61, "window"],
      ],
    },
    {
      name: "침실 2",
      box: [249, 426, 368, 574],
      openings: [
        ["north", 328, 36, "door"],
        ["south", 303, 68, "window"],
      ],
      notch: { corner: "ne", width: 18, depth: 43 },
    },
    {
      name: "침실 3",
      box: [113, 426, 249, 574],
      openings: [
        ["north", 222, 38, "door"],
        ["south", 183, 68, "window"],
      ],
    },
    {
      name: "공용욕실",
      box: [113, 318, 193, 426],
      openings: [["east", 404, 34, "door"]],
      floorFinish: "stone",
    },
    {
      name: "부부욕실",
      box: [545, 249, 626, 358],
      openings: [["south", 573, 40, "door"]],
      floorFinish: "stone",
      notch: { corner: "nw", width: 32, depth: 42 },
    },
    {
      name: "현관",
      box: [193, 293, 259, 373],
      openings: [["north", 223, 47, "door"]],
      openSides: ["south"],
      floorFinish: "stone",
    },
    {
      name: "팬트리",
      box: [271, 318, 368, 373],
      openings: [["south", 329, 41, "door"]],
    },
    {
      name: "드레스룸",
      box: [626, 238, 714, 306],
      openings: [
        ["south", 656, 33, "door"],
        ["north", 652, 33, "window"],
      ],
    },
    { name: "파우더룸", box: [626, 306, 714, 358], openSides: ["south"] },
    {
      name: "다용도실",
      box: [263, 198, 368, 278],
      openings: [
        ["east", 240, 46, "door"],
        ["north", 341, 26, "window"],
      ],
      floorFinish: "stone",
    },
    { name: "복도", box: [193, 373, 368, 426], openSides: ["east"] },
  ],
}

export const gijang59Trace: TracedFloorPlan = {
  width: 850,
  height: 770,
  note: gijangNote,
  spaces: [
    {
      name: "거실",
      box: [363, 360, 550, 591],
      openings: [["south", 455, 125, "window"]],
    },
    {
      name: "주방/식당",
      box: [363, 192, 550, 360],
      openings: [["north", 427, 55, "window"]],
      openSides: ["south"],
    },
    {
      name: "침실 1",
      box: [550, 360, 726, 520],
      openings: [
        ["west", 388, 45, "door"],
        ["south", 596, 63, "window"],
      ],
    },
    {
      name: "침실 2",
      box: [238, 425, 363, 591],
      openings: [
        ["north", 322, 37, "door"],
        ["south", 295, 68, "window"],
      ],
      notch: { corner: "ne", width: 19, depth: 46 },
    },
    {
      name: "침실 3",
      box: [96, 425, 238, 591],
      openings: [
        ["north", 212, 38, "door"],
        ["south", 169, 69, "window"],
      ],
    },
    {
      name: "공용욕실",
      box: [96, 313, 180, 425],
      openings: [["east", 401, 37, "door"]],
      floorFinish: "stone",
    },
    {
      name: "부부욕실",
      box: [550, 246, 634, 360],
      openings: [["south", 578, 39, "door"]],
      floorFinish: "stone",
      notch: { corner: "nw", width: 34, depth: 47 },
    },
    {
      name: "현관",
      box: [180, 289, 265, 371],
      openings: [["north", 230, 49, "door"]],
      openSides: ["south"],
      floorFinish: "stone",
    },
    {
      name: "팬트리",
      box: [300, 301, 363, 371],
      openings: [["south", 321, 39, "door"]],
    },
    {
      name: "드레스룸",
      box: [574, 192, 726, 307],
      openings: [
        ["south", 665, 37, "door"],
        ["north", 665, 39, "window"],
      ],
      notch: { corner: "sw", width: 61, depth: 61 },
    },
    { name: "파우더룸", box: [634, 307, 726, 360], openSides: ["south"] },
    {
      name: "다용도실",
      box: [266, 192, 363, 298],
      openings: [
        ["east", 246, 47, "door"],
        ["north", 332, 31, "window"],
      ],
      floorFinish: "stone",
    },
    { name: "복도", box: [180, 371, 363, 425], openSides: ["east"] },
  ],
}
