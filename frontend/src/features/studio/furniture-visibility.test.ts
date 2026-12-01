// @vitest-environment happy-dom
import { afterEach, expect, it } from "vite-plus/test"
import { sampleProject } from "./data"
import {
  furnitureViewScope,
  storeFurnitureVisibility,
} from "./furniture-visibility"

afterEach(() => localStorage.clear())
it("isolates local and signed-in accounts, copied homes and repeated IDs on different storeys", () => {
  const base = sampleProject
  const upper = { ...base, activeFloorId: "upper" }
  const key = furnitureViewScope(base, true, "han")
  const other = [
    furnitureViewScope(base, true, "kim"),
    furnitureViewScope(base, false),
    furnitureViewScope({ ...base, id: base.id + "-copy" }, true, "han"),
    furnitureViewScope(upper, true, "han"),
  ]
  expect(new Set([key, ...other]).size).toBe(5)
  const id = base.furniture[0].id
  storeFurnitureVisibility(key, id, true)
  storeFurnitureVisibility(key, "second", true)
  storeFurnitureVisibility(key, id, false)
  expect(localStorage.length).toBe(1)
  for (const scope of other) storeFurnitureVisibility(scope, id, false)
  expect(localStorage.length).toBe(1)
})
