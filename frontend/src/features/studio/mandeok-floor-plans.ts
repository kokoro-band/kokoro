import type { TracedFloorPlan } from "./traced-floor-plan"

export const mandeok39Trace: TracedFloorPlan = {
  width: 714,
  height: 1200,
  note: "비확장형으로 거실 앞 발코니는 제외했어요.",
  spaces: [
    {
      name: "거실",
      box: [143, 620, 586, 893],
      openings: [["south", 396, 145, "window"]],
    },
    {
      name: "주방/식당",
      box: [143, 296, 441, 620],
      openSides: ["south"],
      notch: { corner: "ne", width: 66, depth: 108 },
    },
    {
      name: "침실",
      box: [375, 150, 586, 404],
      openings: [
        ["west", 358, 66, "door"],
        ["north", 479, 89, "window"],
      ],
    },
    {
      name: "욕실",
      box: [441, 404, 586, 620],
      openings: [["west", 582, 58, "door"]],
      floorFinish: "stone",
    },
    {
      name: "현관",
      box: [270, 150, 375, 296],
      openings: [["north", 322, 79, "door"]],
      openSides: ["south"],
      floorFinish: "stone",
    },
  ],
}

export const mandeok51Trace: TracedFloorPlan = {
  width: 954,
  height: 1200,
  note: "확장형으로 거실 확장 부분은 포함하고 침실 앞 발코니는 제외했어요.",
  spaces: [
    {
      name: "거실",
      box: [169, 613, 502, 1031],
      openings: [["south", 337, 146, "window"]],
    },
    { name: "주방/식당", box: [169, 330, 502, 613], openSides: ["south"] },
    {
      name: "침실 1",
      box: [502, 536, 793, 861],
      openings: [
        ["west", 628, 71, "door"],
        ["south", 709, 120, "window"],
      ],
      notch: { corner: "nw", width: 133, depth: 48 },
    },
    {
      name: "침실 2",
      box: [502, 182, 793, 431],
      openings: [
        ["west", 381, 69, "door"],
        ["north", 645, 97, "window"],
      ],
    },
    {
      name: "욕실",
      box: [502, 431, 716, 584],
      openings: [["west", 475, 58, "door"]],
      floorFinish: "stone",
      notch: { corner: "se", width: 81, depth: 48 },
    },
    {
      name: "현관",
      box: [382, 182, 502, 330],
      openings: [["north", 444, 86, "door"]],
      openSides: ["south"],
      floorFinish: "stone",
    },
  ],
}
