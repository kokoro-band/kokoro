import { Vector3, type OrthographicCamera } from "three"
import type { Point2, RoomLabel, RoomModel } from "./types"

const svgNamespace = "http://www.w3.org/2000/svg"

export function mountPlanDimensions(
  host: HTMLElement,
  camera: OrthographicCamera,
  model: RoomModel,
  focus?: RoomLabel | null
) {
  const svg = document.createElementNS(svgNamespace, "svg")
  svg.classList.add("plan-dimensions")
  svg.setAttribute("role", "img")
  svg.setAttribute("aria-label", "벽 중심선 길이")
  const edges = focus
    ? focus.polygon.map((a, i) => ({
        a,
        b: focus.polygon[(i + 1) % focus.polygon.length],
      }))
    : model.walls
  const spans = edges.map(({ a, b }) => {
    const group = document.createElementNS(svgNamespace, "g")
    const line = document.createElementNS(svgNamespace, "path")
    const label = document.createElementNS(svgNamespace, "text")
    label.setAttribute("text-anchor", "middle")
    label.setAttribute("y", "-4")
    label.textContent =
      Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1000).toLocaleString(
        "ko-KR"
      ) + " mm"
    group.append(line, label)
    svg.appendChild(group)
    return { a, b, group, line, label }
  })
  host.appendChild(svg)
  const projected = new Vector3()
  function screen(point: Point2, width: number, height: number): Point2 {
    projected
      .set(
        point[0] - model.bounds.width / 2,
        0,
        point[1] - model.bounds.depth / 2
      )
      .project(camera)
    return [((projected.x + 1) * width) / 2, ((1 - projected.y) * height) / 2]
  }
  function update() {
    if (svg.style.display === "none") return
    const width = host.clientWidth,
      height = host.clientHeight
    camera.updateMatrixWorld()
    for (const { a, b, group, line, label } of spans) {
      const start = screen(a, width, height),
        end = screen(b, width, height)
      const dx = end[0] - start[0],
        dy = end[1] - start[1]
      const length = Math.hypot(dx, dy)
      const x = (start[0] + end[0]) / 2,
        y = (start[1] + end[1]) / 2
      group.style.display =
        length < 64 || x < -45 || y < -14 || x > width + 45 || y > height + 14
          ? "none"
          : ""
      if (group.style.display === "none") continue
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI
      if (angle > 90) angle -= 180
      if (angle <= -90) angle += 180
      group.setAttribute(
        "transform",
        `translate(${x} ${y}) rotate(${angle}) translate(0 -11)`
      )
      const half = length / 2 - 4
      line.setAttribute("d", `M${-half},-3v6m0,-3H${half}m0,-3v6`)
      label.setAttribute("x", "0")
    }
  }
  return {
    update,
    show(visible: boolean) {
      svg.style.display = visible ? "" : "none"
      update()
    },
    dispose() {
      svg.remove()
    },
  }
}
