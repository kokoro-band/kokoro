import type { CatalogItem } from "../studio/types"

/**
 * Test-only entries for the optional catalog fields that the shipped catalog
 * does not use yet: wall and ceiling mounting, heights and color variants.
 */
export const mountedExamples: CatalogItem[] = [
  {
    id: "mirror-oval",
    name: "타원 벽거울",
    category: "장식",
    description: "타원형 테두리를 두른 현관 벽거울",
    width: 0.54,
    depth: 0.04,
    height: 0.78,
    color: "#B38E6B",
    price: 78000,
    tags: ["미니멀", "거울"],
    placement: "wall",
    variants: [
      { id: "oak", name: "오크", color: "#B38E6B" },
      { id: "charcoal", name: "차콜", color: "#414344" },
    ],
  },
  {
    id: "lamp-dome",
    name: "돔 펜던트 조명",
    category: "장식",
    description: "식탁 위에 매다는 넓은 둥근 갓",
    width: 0.52,
    depth: 0.52,
    height: 0.52,
    color: "#C47C55",
    price: 165000,
    tags: ["펜던트"],
    placement: "ceiling",
  },
]
