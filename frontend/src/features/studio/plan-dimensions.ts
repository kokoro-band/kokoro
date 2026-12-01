import { Vector3, type OrthographicCamera, type Sprite } from "three"
import type { Point2, RoomLabel, RoomModel } from "./types"

const svgNamespace = "http://www.w3.org/2000/svg"

type Rect = { x: number; y: number; w: number; h: number }
type Range = [number, number]

// Distance along a screen-space line where it passes through a rectangle.
// Rectangles use a center and half-extents. The same clipping keeps labels in the viewport.
function intersectRect(
  x: number,
  y: number,
  ux: number,
  uy: number,
  rect: Rect,
  [lo, hi]: Range
): Range | null {
  for (const [position, direction, center, half] of [
    [x, ux, rect.x, rect.w],
    [y, uy, rect.y, rect.h],
  ]) {
    if (half < 0) return null
    if (Math.abs(direction) < 1e-8) {
      if (Math.abs(position - center) > half) return null
      continue
    }
    const a = (center - half - position) / direction,
      b = (center + half - position) / direction
    lo = Math.max(lo, Math.min(a, b))
    hi = Math.min(hi, Math.max(a, b))
    if (lo > hi) return null
  }
  return [lo, hi]
}

function gaps(range: Range, blocked: Range[]): Range[] {
  let start = range[0]
  const output: Range[] = []
  for (const [from, to] of blocked.sort((a, b) => a[0] - b[0])) {
    if (from > start) output.push([start, from])
    start = Math.max(start, to)
  }
  if (start < range[1] || (range[0] === range[1] && !blocked.length))
    output.push([start, range[1]])
  return output
}

function openRanges(
  x: number,
  y: number,
  ux: number,
  uy: number,
  limit: Range,
  rects: Rect[],
  w = 0,
  h = 0
) {
  const blocked: Range[] = []
  const midpoint = (limit[0] + limit[1]) / 2
  const halfLength = (limit[1] - limit[0]) / 2
  const reachX = Math.abs(ux) * halfLength + w
  const reachY = Math.abs(uy) * halfLength + h
  for (const rect of rects) {
    if (
      Math.abs(x + ux * midpoint - rect.x) > rect.w + reachX ||
      Math.abs(y + uy * midpoint - rect.y) > rect.h + reachY
    )
      continue
    const intersection = intersectRect(
      x,
      y,
      ux,
      uy,
      { ...rect, w: rect.w + w, h: rect.h + h },
      limit
    )
    if (intersection) blocked.push(intersection)
  }
  return gaps(limit, blocked)
}

export function mountPlanDimensions(
  host: HTMLElement,
  camera: OrthographicCamera,
  model: RoomModel,
  focus?: RoomLabel | null,
  roomLabels: Sprite[] = []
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
    label.setAttribute("dominant-baseline", "central")
    label.textContent =
      Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1000).toLocaleString(
        "ko-KR"
      ) + " mm"
    group.append(line, label)
    svg.appendChild(group)
    return { a, b, group, line, label, textWidth: 0 }
  })
  host.appendChild(svg)
  // Read all text metrics together while all labels are attached and visible.
  for (const span of spans) {
    span.textWidth =
      span.label.getComputedTextLength?.() ||
      (span.label.textContent?.length ?? 0) * 6
  }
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
    const reserved: Rect[] = []
    const scale = new Vector3()
    for (const sprite of roomLabels) {
      if (!sprite.visible) continue
      sprite.getWorldPosition(projected).project(camera)
      sprite.getWorldScale(scale)
      const w =
        (Math.abs(scale.x * camera.projectionMatrix.elements[0]) * width) / 4
      const h =
        (Math.abs(scale.y * camera.projectionMatrix.elements[5]) * height) / 4
      reserved.push({
        x: ((projected.x + 1) * width) / 2 + (1 - 2 * sprite.center.x) * w,
        y: ((1 - projected.y) * height) / 2 + (2 * sprite.center.y - 1) * h,
        w: w + 2,
        h: h + 2,
      })
    }

    const rulers: {
      line: SVGPathElement
      x: number
      y: number
      ux: number
      uy: number
      half: number
    }[] = []
    for (const span of spans) {
      const { a, b, group, line, label } = span
      const start = screen(a, width, height),
        end = screen(b, width, height)
      const dx = end[0] - start[0],
        dy = end[1] - start[1]
      const length = Math.hypot(dx, dy)
      group.style.display = ""
      const half = length / 2 - 4
      const textHalf = span.textWidth / 2 + 3
      const travel = half - textHalf
      if (travel <= 0) {
        group.style.display = "none"
        continue
      }
      let angle = Math.atan2(dy, dx)
      if (angle > Math.PI / 2) angle -= Math.PI
      if (angle <= -Math.PI / 2) angle += Math.PI
      const ux = Math.cos(angle),
        uy = Math.sin(angle)
      const mx = (start[0] + end[0]) / 2,
        my = (start[1] + end[1]) / 2
      const w = Math.abs(ux) * textHalf + Math.abs(uy) * 8
      const h = Math.abs(uy) * textHalf + Math.abs(ux) * 8
      const viewport = {
        x: width / 2,
        y: height / 2,
        w: width / 2 - w,
        h: height / 2 - h,
      }
      let best:
        | { offset: number; along: number; bounds: Rect; score: number }
        | undefined
      // Keep the dimension on its wall, sliding it along either side to the nearest clear spot.
      for (const offset of [-11, 11, -20, 20]) {
        const labelOffset = offset + Math.sign(offset) * 9
        const x = mx - uy * labelOffset,
          y = my + ux * labelOffset
        const limit = intersectRect(x, y, ux, uy, viewport, [-travel, travel])
        if (!limit) continue
        for (const [lo, hi] of openRanges(
          x,
          y,
          ux,
          uy,
          limit,
          reserved,
          w,
          h
        )) {
          const along = Math.max(lo, Math.min(0, hi))
          const score =
            Math.abs(along) +
            (Math.abs(offset) - 11) * 1.5 +
            (offset > 0 ? 2 : 0)
          if (!best || score < best.score)
            best = {
              offset,
              along,
              score,
              bounds: { x: x + ux * along, y: y + uy * along, w, h },
            }
        }
      }
      if (!best) {
        group.style.display = "none"
        continue
      }
      const { offset, along, bounds } = best
      reserved.push(bounds)
      group.setAttribute(
        "transform",
        `translate(${mx} ${my}) rotate(${(angle * 180) / Math.PI}) translate(0 ${offset})`
      )
      label.setAttribute("x", String(along))
      label.setAttribute("y", String(Math.sign(offset) * 9))
      rulers.push({
        line,
        x: mx - uy * offset,
        y: my + ux * offset,
        ux,
        uy,
        half,
      })
    }
    // Draw witness lines only through free space, including when another wall crosses a label.
    for (const { line, x, y, ux, uy, half } of rulers) {
      const parts: string[] = []
      for (const [from, to] of openRanges(
        x,
        y,
        ux,
        uy,
        [-half, half],
        reserved
      )) {
        parts.push(`M${from},0H${to}`)
        if (from === -half) parts.push(`M${from},-3v6`)
        if (to === half) parts.push(`M${to},-3v6`)
      }
      line.setAttribute("d", parts.join(" "))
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
