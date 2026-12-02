// @vitest-environment happy-dom
import * as THREE from "three"
import { expect, it, vi } from "vite-plus/test"
import { loadFloorMaps } from "./floor-patterns"

it("keeps the shared finish color before download and reallocates the GPU texture for the decoded tile", () => {
  using canvas = vi.spyOn(HTMLCanvasElement.prototype, "getContext")
  canvas.mockReturnValue({
    fillRect() {},
  } as unknown as CanvasRenderingContext2D)
  const arrivals = new Map<string, (image: HTMLImageElement) => void>()
  using images = vi.spyOn(THREE.ImageLoader.prototype, "load")
  images.mockImplementation((url, onLoad) => {
    if (onLoad) arrivals.set(url, onLoad)
    return new Image()
  })
  const maps = loadFloorMaps(
    [
      { name: "주방", polygon: [], floorFinish: "stone" },
      { name: "욕실", polygon: [], floorFinish: "stone" },
    ],
    16
  )
  expect([...maps.keys()]).toEqual(["oak", "stone"])
  const tile = maps.get("stone")!
  const fallback = tile.image as HTMLCanvasElement
  expect([fallback.width, fallback.height]).toEqual([1, 1])
  expect(tile.repeat.toArray()).toEqual([1 / 1.2, 1 / 1.2])
  expect(maps.get("oak")!.repeat.toArray()).toEqual([1 / 2.4, 1 / 1.2])
  const released = vi.fn()
  tile.addEventListener("dispose", released)
  const decoded = new Image(768, 768)
  arrivals.get("/models/finishes/stone-floor.webp")!(decoded)
  expect(released).toHaveBeenCalledOnce()
  expect(tile.image).toBe(decoded)
  expect(maps.get("oak")!.image).toBe(fallback)
})
