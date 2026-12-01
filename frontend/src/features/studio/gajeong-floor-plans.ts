import type { TracedFloorPlan } from "./traced-floor-plan"

export const gajeong49Trace: TracedFloorPlan = {
  width: 955,
  height: 1200,
  note: "4층 이상 평면에서 발코니와 대피공간을 제외했어요.",
  spaces: [
    {
      name: "거실",
      box: [140, 633, 490, 1044],
      openings: [["south", 302, 217, "window"]],
    },
    {
      name: "주방/식당",
      box: [140, 450, 490, 633],
      openSides: ["south"],
      notch: { corner: "ne", width: 186, depth: 59 },
    },
    {
      name: "침실 1",
      box: [490, 633, 797, 896],
      openings: [
        ["west", 674, 66, "door"],
        ["south", 615, 156, "window"],
      ],
    },
    {
      name: "침실 2",
      box: [140, 145, 386, 450],
      openings: [
        ["east", 406, 62, "door"],
        ["north", 256, 110, "window"],
      ],
    },
    {
      name: "공용욕실",
      box: [490, 485, 677, 633],
      openings: [["west", 521, 61, "door"]],
      floorFinish: "stone",
    },
    {
      name: "현관",
      box: [490, 289, 587, 381],
      openings: [["east", 337, 69, "door"]],
      openSides: ["west"],
      floorFinish: "stone",
    },
    { name: "복도", box: [386, 289, 490, 510], openSides: ["south"] },
  ],
}
