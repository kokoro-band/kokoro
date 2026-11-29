// @vitest-environment happy-dom
import { OrthographicCamera, Sprite } from "three"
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

  it("moves the annotation away from a room sprite and restores it when the furniture moves the sprite", () => {
    const host = document.createElement("div")
    Object.defineProperties(host, {
      clientWidth: { value: 500 },
      clientHeight: { value: 400 },
    })
    const camera = new OrthographicCamera(-5, 5, 4, -4, 0.1, 100)
    camera.position.set(0, 10, 0)
    camera.up.set(0, 0, -1)
    camera.lookAt(0, 0, 0)
    const wall = {
      id: "bathroom",
      a: [1, 4] as [number, number],
      b: [9, 4] as [number, number],
      thickness: 0.12,
    }
    const model = {
      ...sampleProject.room!,
      bounds: { width: 10, depth: 8 },
      walls: [wall],
    }
    const sprite = new Sprite()
    sprite.position.set(0, 2.6, -0.42)
    sprite.scale.set(5, 0.65, 1)
    const dimensions = mountPlanDimensions(host, camera, model, null, [sprite])
    const group = host.querySelector("g")!
    const label = host.querySelector("text")!
    const placement = () => [
      group.getAttribute("transform"),
      label.getAttribute("x"),
      label.getAttribute("y"),
    ]
    sprite.visible = false
    dimensions.update()
    const clear = placement()
    sprite.visible = true
    dimensions.update()
    expect(group.style.display).not.toBe("none")
    expect(placement()).not.toEqual(clear)
    sprite.position.x = 8
    dimensions.update()
    expect(placement()).toEqual(clear)
    sprite.position.x = 0
    sprite.scale.set(12, 8, 1)
    dimensions.update()
    expect(group.style.display).toBe("none")
    sprite.position.x = 12
    dimensions.update()
    expect(group.style.display).not.toBe("none")
    camera.zoom = 0.1
    camera.updateProjectionMatrix()
    dimensions.update()
    expect(group.style.display).toBe("none")
    camera.zoom = 1.25
    camera.updateProjectionMatrix()
    dimensions.update()
    expect(group.style.display).not.toBe("none")
  })
})
