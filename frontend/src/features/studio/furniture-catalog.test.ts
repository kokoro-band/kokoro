/// <reference types="node" />
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"

import { describe, expect, it } from "vite-plus/test"

import { catalog } from "./data"
import { parseFurnitureCatalog } from "./furniture-catalog"

const source = JSON.parse(
  readFileSync(
    new URL(
      "../../../../docs/contracts/furniture-catalog.json",
      import.meta.url
    ),
    "utf8"
  )
)

describe("shared furniture catalog", () => {
  it("consumes the complete shared source without changing existing footprints", () => {
    expect(catalog).toEqual(source.items)
    expect(catalog.map(({ id, width, depth }) => [id, width, depth])).toEqual(
      expect.arrayContaining([
        ["sofa-cloud", 2.2, 0.92],
        ["sofa-moss", 2.1, 0.95],
        ["table-oak", 1.25, 0.7],
        ["table-white", 1, 1],
        ["chair-shell", 0.65, 0.65],
        ["chair-sand", 0.65, 0.65],
        ["plant-olive", 0.55, 0.55],
        ["lamp-arc", 0.5, 0.5],
        ["table-island", 1.5, 0.75],
        ["storage-cart", 0.76, 0.45],
        ["storage-linen", 0.55, 0.42],
        ["storage-vanity", 0.86, 0.5],
      ])
    )
    for (const item of source.items) {
      if (!item.modelUrl) continue
      const bytes = readFileSync(
        new URL(`../../../public${item.modelUrl}`, import.meta.url)
      )
      expect(bytes.subarray(0, 4).toString()).toBe("glTF")
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(
        item.provenance.publishedModelSha256 ?? item.provenance.modelSha256
      )
    }
  })

  it.each(["침대", "수납", "설비"])(
    "accepts %s as a furniture category",
    (category) => {
      const item = { ...source.items[0], category }
      expect(parseFurnitureCatalog({ ...source, items: [item] })).toEqual([
        item,
      ])
    }
  )

  it("rejects unverifiable or duplicate retail identities", () => {
    const product = source.items.find(
      (item: { id: string }) => item.id === "ikea-70351886"
    )
    expect(product).toBeDefined()
    const parse = (items: unknown[]) =>
      parseFurnitureCatalog({ ...source, items })
    expect(() =>
      parse([product, { ...product, id: "duplicate-article" }])
    ).toThrow()
    for (const patch of [
      { articleNumber: "" },
      { height: 0 },
      { priceObservedOn: "2026-02-31" },
      { manufacturerUrl: "javascript:void(0)" },
      {
        offers: [
          {
            store: "오늘의집",
            url: "http://example.com",
            evidence: "product-page",
          },
        ],
      },
    ])
      expect(() =>
        parse([{ ...product, commerce: { ...product.commerce, ...patch } }])
      ).toThrow()
  })

  it("rejects duplicate IDs", () => {
    expect(() =>
      parseFurnitureCatalog({
        ...source,
        items: [source.items[0], source.items[0]],
      })
    ).toThrow("ID")
  })

  it.each([0, -1, NaN, Infinity, "2", null])(
    "rejects invalid dimensions %s",
    (value) => {
      for (const field of ["width", "depth"]) {
        expect(() =>
          parseFurnitureCatalog({
            ...source,
            items: [{ ...source.items[0], [field]: value }],
          })
        ).toThrow("양수")
      }
    }
  )

  it("rejects malformed display fields", () => {
    for (const patch of [
      { floorCovering: "loose" },
      { floorCovering: "round", width: 2, depth: 1 },
      { category: ["소파"] },
      { category: "전체" },
      { price: -1 },
      { color: "red" },
      { modelUrl: "https://example.com/model.glb" },
    ]) {
      expect(() =>
        parseFurnitureCatalog({
          ...source,
          items: [{ ...source.items[0], ...patch }],
        })
      ).toThrow()
    }
  })

  it("supports absent GLB URLs but rejects unsupported metadata", () => {
    const { modelUrl: _url, ...item } = source.items[0]
    expect(
      parseFurnitureCatalog({ ...source, items: [item] })[0].modelUrl
    ).toBeUndefined()
    for (const patch of [
      { version: 2 },
      { unit: "cm" },
      { priceKind: "verified" },
      { currency: "USD" },
      { items: [] },
    ]) {
      expect(() => parseFurnitureCatalog({ ...source, ...patch })).toThrow()
    }
  })
})
