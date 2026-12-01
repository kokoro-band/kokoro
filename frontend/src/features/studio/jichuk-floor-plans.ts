import type { TracedFloorPlan } from "./traced-floor-plan"

export const jichuk46Trace: TracedFloorPlan = {
  width: 850,
  height: 711,
  spaces: [
    {
      name: "거실",
      box: [295, 340, 527, 603],
      openings: [["south", 408, 154, "window"]],
    },
    { name: "주방/식당", box: [327, 102, 527, 340], openSides: ["south"] },
    {
      name: "침실 1",
      box: [527, 335, 746, 530],
      openings: [["west", 368, 47, "door"]],
    },
    {
      name: "침실 2",
      box: [104, 408, 295, 603],
      openings: [
        ["north", 264, 44, "door"],
        ["south", 181, 97, "window"],
      ],
    },
    {
      name: "욕실",
      box: [104, 256, 217, 408],
      floorFinish: "stone",
      openings: [["east", 375, 43, "door"]],
      notch: { corner: "nw", width: 49, depth: 67 },
    },
    {
      name: "현관",
      box: [217, 240, 289, 340],
      floorFinish: "stone",
      openSides: ["south"],
      openings: [["north", 254, 55, "door"]],
    },
    { name: "팬트리", box: [527, 242, 613, 335], openSides: ["west"] },
    { name: "드레스룸", box: [613, 242, 746, 335], openSides: ["south"] },
    { name: "복도", box: [217, 340, 295, 408], openSides: ["east"] },
  ],
}

export const jichuk55Trace: TracedFloorPlan = {
  width: 950,
  height: 675,
  spaces: [
    {
      name: "거실",
      box: [404, 318, 632, 579],
      openings: [["south", 521, 150, "window"]],
    },
    {
      name: "주방/식당",
      box: [372, 106, 568, 318],
      openSides: ["south"],
      openings: [["north", 462, 64, "window"]],
    },
    {
      name: "침실 1",
      box: [632, 318, 851, 507],
      openings: [["west", 347, 51, "door"]],
    },
    {
      name: "침실 2",
      box: [104, 386, 285, 579],
      openings: [
        ["north", 255, 45, "door"],
        ["south", 190, 102, "window"],
      ],
    },
    {
      name: "알파룸",
      box: [285, 386, 404, 579],
      openings: [
        ["north", 374, 46, "door"],
        ["south", 350, 62, "window"],
      ],
    },
    {
      name: "공용욕실",
      box: [104, 247, 218, 386],
      floorFinish: "stone",
      openings: [["east", 359, 43, "door"]],
    },
    {
      name: "부부욕실",
      box: [741, 178, 851, 318],
      floorFinish: "stone",
      openings: [
        ["south", 767, 40, "door"],
        ["north", 771, 38, "window"],
      ],
      notch: { corner: "ne", width: 52, depth: 58 },
    },
    {
      name: "현관",
      box: [254, 197, 322, 318],
      floorFinish: "stone",
      openSides: ["south"],
      openings: [["north", 291, 55, "door"]],
    },
    { name: "팬트리", box: [568, 231, 632, 318], openSides: ["west"] },
    { name: "드레스룸", box: [632, 231, 741, 318], openSides: ["south"] },
    { name: "복도", box: [218, 318, 404, 386], openSides: ["east"] },
  ],
}
