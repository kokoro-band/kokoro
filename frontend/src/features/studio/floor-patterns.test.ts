// @vitest-environment happy-dom
import * as THREE from "three"
import { expect, it, vi } from "vite-plus/test"
import { loadRoomMaps } from "./floor-patterns"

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
  const maps = loadRoomMaps(
    {
      rooms: [
        { name: "주방", polygon: [], floorFinish: "stone" },
        { name: "욕실", polygon: [], floorFinish: "stone" },
      ],
      openings: [],
    },
    "3d",
    16
  )
  expect([...maps.keys()]).toEqual(["oak", "stone"])
  const door = {
    id: "door",
    wallId: "wall",
    type: "door" as const,
    from: 0.1,
    to: 1,
    bottom: 0,
    top: 2.1,
  }
  const withDoor = { rooms: [], openings: [door] }
  expect(loadRoomMaps(withDoor, "2d", 16).has("door-oak")).toBe(false)
  expect(arrivals.has("/models/finishes/oak-door.webp")).toBe(false)
  for (const mode of ["3d", "vr"] as const) {
    const veneer = loadRoomMaps(withDoor, mode, 16).get("door-oak")!
    expect(veneer.repeat.toArray()).toEqual([1 / 0.9, 1 / 2.1])
    expect(arrivals.has("/models/finishes/oak-door.webp")).toBe(true)
  }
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
