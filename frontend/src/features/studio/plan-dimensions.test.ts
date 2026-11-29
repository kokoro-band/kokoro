// @vitest-environment happy-dom
import { OrthographicCamera } from "three"
import { describe, expect, it } from "vite-plus/test"
import { mountPlanDimensions } from "./plan-dimensions"
import { sampleProject } from "./data"

describe("wall dimensions on the floor plan", () => {
  it("measures an angled wall in millimetres and keeps its annotation aligned when zoomed", () => {
    const host = document.createElement("div")
    Object.defineProperties(host, {
      clientWidth: { value: 500 },
      clientHeight: { value: 400 },
    })
    const camera = new OrthographicCamera(-5, 5, 4, -4, 0.1, 100)
    camera.position.set(0, 10, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    const model = {
      ...sampleProject.room!,
      bounds: { width: 10, depth: 8 },
      walls: [
        {
          id: "diagonal",
          a: [1, 1] as [number, number],
          b: [4, 5] as [number, number],
          thickness: 0.12,
        },
      ],
    }
    const dimensions = mountPlanDimensions(host, camera, model)
    dimensions.show(true)
    expect(host.querySelector("text")?.textContent).toBe("5,000 mm")
    const length = () => host.querySelector("path")?.getAttribute("d")
    const before = length()
    camera.zoom = 1.5
    camera.updateProjectionMatrix()
    dimensions.update()
    expect(length()).not.toBe(before)
    expect(host.querySelector("text")?.textContent).toBe("5,000 mm")
    dimensions.show(false)
    expect(host.querySelector("svg")?.style.display).toBe("none")
    dimensions.dispose()
    expect(host.children).toHaveLength(0)
  })
})
