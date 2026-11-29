import { Vector3, type BoxHelper, type Camera } from "three"

export function followSelection() {
  const point = new Vector3()
  return (
    toolbar: HTMLElement,
    outline: BoxHelper | undefined | null,
    camera: Camera,
    width: number,
    height: number
  ) => {
    const corners = outline?.geometry.getAttribute("position")
    let left = Infinity
    let right = -Infinity
    let top = Infinity
    let bottom = -Infinity
    if (corners) {
      for (let i = 0; i < corners.count; i++) {
        point.fromBufferAttribute(corners, i).project(camera)
        if (point.z < -1 || point.z > 1) continue
        const x = ((point.x + 1) * width) / 2
        const y = ((1 - point.y) * height) / 2
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
    }
    const hidden =
      width <= 0 ||
      height <= 0 ||
      right < 0 ||
      left > width ||
      bottom < 0 ||
      top > height
    if (toolbar.hidden !== hidden) toolbar.hidden = hidden
    if (hidden) return
    const margin = 6
    const half = toolbar.offsetWidth / 2
    const x = Math.max(
      half + margin,
      Math.min(width - half - margin, (left + right) / 2)
    )
    const y =
      top >= toolbar.offsetHeight + margin * 2
        ? top - margin
        : Math.min(height - margin, bottom + toolbar.offsetHeight + margin)
    const transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`
    if (toolbar.style.transform !== transform)
      toolbar.style.transform = transform
  }
}
