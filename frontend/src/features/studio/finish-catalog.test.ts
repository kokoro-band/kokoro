/// <reference types="node" />
import { readFileSync } from "node:fs"

import { describe, expect, it } from "vite-plus/test"

import { finishById, finishCatalog } from "./finish-data"
import { parseFinishCatalog } from "./finish-catalog"

const source = JSON.parse(
  readFileSync(
    new URL("../../../../docs/contracts/finish-catalog.json", import.meta.url),
    "utf8"
  )
)

describe("shared finish catalog", () => {
  it("consumes the shared source with eight floor and eight wall example finishes", () => {
    expect(finishCatalog).toEqual(source.items)
    expect(finishCatalog.filter((item) => item.kind === "floor")).toHaveLength(
      8
    )
    expect(finishCatalog.filter((item) => item.kind === "wall")).toHaveLength(8)
    expect(finishById("oak-plank")).toMatchObject({
      name: "강마루 오크",
      kind: "floor",
    })
    expect(finishById("missing")).toBeUndefined()
  })

  it.each([
    ["duplicate id", (items: unknown[]) => [...items, items[0]]],
    [
      "unknown kind",
      (items: Record<string, unknown>[]) => [{ ...items[0], kind: "ceiling" }],
    ],
    [
      "negative price",
      (items: Record<string, unknown>[]) => [{ ...items[0], price: -1 }],
    ],
    [
      "fractional price",
      (items: Record<string, unknown>[]) => [{ ...items[0], price: 1.5 }],
    ],
    [
      "bad color",
      (items: Record<string, unknown>[]) => [{ ...items[0], color: "red" }],
    ],
    [
      "roughness above one",
      (items: Record<string, unknown>[]) => [{ ...items[0], roughness: 2 }],
    ],
    [
      "unknown pattern",
      (items: Record<string, unknown>[]) => [
        { ...items[0], pattern: { type: "stars", scale: 1 } },
      ],
    ],
    [
      "zero pattern scale",
      (items: Record<string, unknown>[]) => [
        { ...items[0], pattern: { type: "tiles", scale: 0 } },
      ],
    ],
  ])("rejects %s", (_, change) => {
    expect(() =>
      parseFinishCatalog({
        ...source,
        items: change(structuredClone(source.items)),
      })
    ).toThrow()
  })

  it("rejects prices that are not marked as examples", () => {
    expect(() =>
      parseFinishCatalog({ ...source, priceKind: "quote" })
    ).toThrow()
    expect(() => parseFinishCatalog({ ...source, items: [] })).toThrow()
  })
})
