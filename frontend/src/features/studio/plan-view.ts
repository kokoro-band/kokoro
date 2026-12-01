import * as THREE from "three"
import { hasAuthoredPlanParts, makeFurnitureFromParts } from "./furniture-parts"
import type { CatalogItem, Furniture, Point2, RoomLabel } from "./types"
import { insideRoom, overlaps, type Box } from "./placement-issues"
import { labelPoint } from "./room-builder"

/** Fit both axes in meters. Keeping camera.zoom separate preserves the user's zoom on resize. */
export function fitPlanCamera(
  camera: THREE.OrthographicCamera,
  width: number,
  depth: number,
  aspect: number
) {
  const halfHeight = Math.max(depth, width / aspect, 0.5) * 0.59
  camera.top = halfHeight
  camera.bottom = -halfHeight
  camera.left = -halfHeight * aspect
  camera.right = halfHeight * aspect
  camera.updateProjectionMatrix()
}

/** Prefer the center; use the nearest empty label-sized patch if a furnishing covers it. */
export function planLabelAnchor(
  room: RoomLabel,
  occupied: Box[],
  width: number,
  depth: number
): Point2 {
  const center = labelPoint(room.polygon)
  const labelBox = (point: Point2): Box => ({
    center: point,
    x: [1, 0],
    z: [0, 1],
    width: width / 2,
    depth: depth / 2,
  })
  const middle = labelBox(center)
  if (
    insideRoom(room.polygon, middle) &&
    !occupied.some((piece) => overlaps(middle, piece))
  )
    return center
  const xs = room.polygon.map(([x]) => x)
  const zs = room.polygon.map(([, z]) => z)
  const left = Math.min(...xs) + width / 2
  const right = Math.max(...xs) - width / 2
  const top = Math.min(...zs) + depth / 2
  const bottom = Math.max(...zs) - depth / 2
  if (right < left || bottom < top) return center
  let nearest = center
  let bestScore = Infinity
  let leastCovered = Infinity
  const obstacles = occupied
    .map((box) => {
      const dx = Math.abs(box.x[0]) * box.width + Math.abs(box.z[0]) * box.depth
      const dz = Math.abs(box.x[1]) * box.width + Math.abs(box.z[1]) * box.depth
      return {
        box,
        left: box.center[0] - dx,
        right: box.center[0] + dx,
        top: box.center[1] - dz,
        bottom: box.center[1] + dz,
      }
    })
    .filter(
      (b) =>
        b.right > left - width / 2 &&
        b.left < right + width / 2 &&
        b.bottom > top - depth / 2 &&
        b.top < bottom + depth / 2
    )
  for (let col = 0; col <= 8; col++) {
    for (let row = 0; row <= 8; row++) {
      const candidate: Point2 = [
        left + ((right - left) * col) / 8,
        top + ((bottom - top) * row) / 8,
      ]
      const distance = Math.hypot(
        candidate[0] - center[0],
        candidate[1] - center[1]
      )
      if (leastCovered === 0 && distance >= bestScore) continue
      const box = labelBox(candidate)
      if (!insideRoom(room.polygon, box)) continue
      // In a full room, prefer a small overlap at the edge over obscuring the center of a piece.
      let covered = 0
      for (const obstacle of obstacles) {
        if (!overlaps(box, obstacle.box)) continue
        const dx =
          Math.min(candidate[0] + box.width, obstacle.right) -
          Math.max(candidate[0] - box.width, obstacle.left)
        const dz =
          Math.min(candidate[1] + box.depth, obstacle.bottom) -
          Math.max(candidate[1] - box.depth, obstacle.top)
        covered += dx * dz
      }
      if (covered > leastCovered + 1e-8) continue
      // Prefer a little breathing room at the wall when another free location is nearby.
      const edgeClear = insideRoom(room.polygon, {
        ...box,
        width: box.width + 0.08,
        depth: box.depth + 0.08,
      })
      const score = distance + (edgeClear ? 0 : 0.35)
      if (covered < leastCovered - 1e-8 || score < bestScore) {
        leastCovered = covered
        nearest = candidate
        bestScore = score
      }
    }
  }
  return nearest
}

/** Layered plan symbols lie flat in the same local X/Z coordinates as the GLB footprint. */
export function planFurnitureSymbol(item: Furniture, entry?: CatalogItem) {
  const { width, depth } = item.size ?? entry ?? { width: 0.6, depth: 0.6 }
  if (entry?.floorCovering) {
    const rug = makeFurnitureFromParts(entry.id, item.color)!
    rug.position.y = 0.006
    rug.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const material = object.material as THREE.MeshStandardMaterial
      object.material = new THREE.MeshBasicMaterial({ color: material.color })
      material.dispose()
    })
    return rug
  }
  const group = new THREE.Group()
  if (
    entry &&
    !item.size &&
    (item.catalogId.startsWith("air-") || hasAuthoredPlanParts(item.catalogId))
  ) {
    const model = makeFurnitureFromParts(entry.id, item.color)
    if (model) {
      model.scale.y = 0.008
      model.position.y = 0.035
      model.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return
        const surface = part.material as THREE.MeshStandardMaterial
        part.material = new THREE.MeshBasicMaterial({ color: surface.color })
        surface.dispose()
      })
      group.add(model)
      return group
    }
  }
  const ink = new THREE.Color(item.color).lerp(new THREE.Color("#283931"), 0.64)
  const fill = new THREE.Color(item.color).lerp(new THREE.Color("#fbf7ee"), 0.4)
  const light = new THREE.Color(item.color).lerp(
    new THREE.Color("#ffffff"),
    0.72
  )
  const trim = Math.min(width, depth) * 0.035
  let layer = 0
  function panel(
    x: number,
    z: number,
    w: number,
    d: number,
    color: THREE.Color,
    radius: number
  ) {
    const shape = new THREE.Shape()
    const a = w / 2,
      b = d / 2,
      r = Math.min(radius, a, b)
    shape.moveTo(-a + r, -b)
    shape.lineTo(a - r, -b)
    shape.quadraticCurveTo(a, -b, a, -b + r)
    shape.lineTo(a, b - r)
    shape.quadraticCurveTo(a, b, a - r, b)
    shape.lineTo(-a + r, b)
    shape.quadraticCurveTo(-a, b, -a, b - r)
    shape.lineTo(-a, -b + r)
    shape.quadraticCurveTo(-a, -b, -a + r, -b)
    const mesh = new THREE.Mesh(
      new THREE.ShapeGeometry(shape, 6),
      new THREE.MeshBasicMaterial({ color })
    )
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set(x, 0.035 + layer++ * 0.001, z)
    group.add(mesh)
  }
  function edged(
    x: number,
    z: number,
    w: number,
    d: number,
    color: THREE.Color,
    radius: number
  ) {
    panel(x, z, w, d, ink, radius)
    const t = Math.min(trim, w * 0.16, d * 0.16)
    panel(x, z, w - 2 * t, d - 2 * t, color, Math.max(radius - t, 0))
  }
  const r = Math.min(width, depth)
  const id = item.catalogId
  if (id === "laundry-drum-washer") {
    edged(0, -0.018, width, depth - 0.036, light, 0.013)
    panel(0, 0.183, 0.505, 0.09, fill, 0.008)
    panel(0.163, 0.179, 0.056, 0.056, ink, 0.028)
    panel(0.057, 0.175, 0.127, 0.038, ink, 0.004)
    panel(0, 0.247, 0.34, 0.045, ink, 0.021)
    panel(0.173, 0.259, 0.027, 0.032, ink, 0.007)
  } else if (id === "laundry-woven-basket") {
    edged(0, 0, width, depth, fill, 0.025)
    edged(0, 0, width - 0.039, depth - 0.037, light, 0.018)
    for (const x of [-0.13, -0.065, 0, 0.065, 0.13])
      panel(x, 0, 0.01, 0.292, fill, 0.004)
    for (const x of [-0.19, 0.19]) panel(x, 0, 0.013, 0.12, ink, 0.004)
  } else if (id === "laundry-drying-rack") {
    for (const z of [-0.2625, 0.2625]) panel(0, z, width, 0.015, ink, 0.006)
    for (const x of [-0.61, 0.61]) panel(x, 0, 0.02, depth, ink, 0.007)
    for (const x of [
      -0.5, -0.42, -0.34, -0.25, -0.165, -0.082, 0, 0.082, 0.165, 0.25, 0.34,
      0.42, 0.5,
    ])
      panel(x, 0, 0.014, 0.516, fill, 0.006)
  } else if (id === "bath-slim-vanity") {
    edged(0, 0, width, depth, light, 0.012)
    edged(0, 0.028, width * 0.69, depth * 0.58, fill, 0.027)
    panel(0, -0.122, 0.025, 0.078, ink, 0.008)
    panel(0, 0.012, 0.03, 0.03, ink, 0.015)
  } else if (id === "bath-glass-shower") {
    edged(0, 0, width, depth, light, 0.025)
    panel(0.117, -0.259, 0.174, 0.05, ink, 0.008)
    panel(0.375, -0.01, 0.016, 0.74, ink, 0.004)
    panel(0, 0.357, 0.76, 0.016, ink, 0.004)
    panel(-0.138, 0.377, 0.024, 0.042, ink, 0.006)
    panel(-0.15, -0.23, 0.025, 0.26, ink, 0.008)
    edged(-0.15, -0.12, 0.174, 0.174, fill, 0.087)
  } else if (id === "kitchen-induction-base") {
    edged(0, 0, width, depth, light, 0.01)
    panel(0, -0.004, 0.677, 0.464, ink, 0.008)
    for (const [x, z, radius] of [
      [-0.15, 0, 0.126],
      [0.15, -0.1, 0.083],
      [0.15, 0.1, 0.065],
    ]) {
      const diameter = radius * 2
      panel(x, z, diameter + 0.008, diameter + 0.008, light, radius + 0.004)
      panel(x, z, diameter - 0.008, diameter - 0.008, ink, radius - 0.004)
    }
  } else if (id === "bath-compact-toilet") {
    edged(0, depth * 0.125, width * 0.98, depth * 0.75, light, width / 2)
    edged(0, depth * 0.13, width * 0.63, depth * 0.5, fill, width * 0.32)
    edged(0, -depth * 0.36, width, depth * 0.28, light, width * 0.08)
  } else if (id === "kitchen-fridge") {
    // The door and its protruding grip show which side must remain accessible.
    edged(0, -0.035, width, depth - 0.07, fill, 0.02)
    edged(0, 0.247, width - 0.01, 0.035, light, 0.012)
    edged(-0.224, 0.286, 0.026, 0.048, light, 0.005)
  } else if (id === "kitchen-sink-unit") {
    edged(0, 0, width, depth, fill, r * 0.04)
    edged(
      -width * 0.114,
      depth * 0.02,
      width * 0.43,
      depth * 0.58,
      light,
      r * 0.07
    )
    panel(-width * 0.114, -depth * 0.25, trim, depth * 0.22, ink, trim * 0.4)
    for (let i = 0; i < 4; i++)
      panel(
        width * (0.18 + i * 0.06),
        0,
        trim * 0.45,
        depth * 0.4,
        ink,
        trim * 0.2
      )
  } else if (item.category === "침대") {
    edged(0, 0, width, depth, fill, r * 0.065)
    const n = id === "bed-day" ? 1 : 2
    for (let i = 0; i < n; i++)
      edged(
        (i - (n - 1) / 2) * width * 0.45,
        -depth * 0.33,
        (width * 0.84) / n,
        depth * 0.2,
        light,
        r * 0.065
      )
    panel(0, -depth * 0.13, width * 0.93, trim, ink, 0)
  } else if (item.category === "소파") {
    edged(0, 0, width, depth, fill, r * 0.15)
    const n = id === "sofa-reading" ? 1 : id === "sofa-moss" ? 2 : 3
    for (let i = 0; i < n; i++) {
      const span = (width * 0.8) / n
      edged(
        (i - (n - 1) / 2) * span,
        depth * 0.055,
        span,
        depth * 0.62,
        light,
        r * 0.065
      )
    }
  } else if (item.category === "의자") {
    const round = id === "chair-stool"
    edged(0, 0, width, depth, fill, r * (round ? 0.5 : 0.18))
    if (!round) panel(0, -depth * 0.3, width * 0.88, trim, ink, trim / 2)
  } else if (item.category === "수납") {
    edged(0, 0, width, depth, fill, r * 0.04)
    panel(0, -depth * 0.2, trim, depth * 0.53, ink, 0)
    panel(0, depth * 0.22, width * 0.93, trim, ink, 0)
  } else if (item.category === "장식") {
    edged(0, 0, width, depth, light, r * 0.5)
    if (id.startsWith("plant-")) {
      for (let i = 0; i < 5; i++) {
        const angle = (i * Math.PI * 2) / 5
        panel(
          Math.sin(angle) * width * 0.17,
          Math.cos(angle) * depth * 0.17,
          width * 0.28,
          depth * 0.29,
          fill,
          r * 0.14
        )
      }
    } else edged(0, 0, width * 0.52, depth * 0.52, fill, r * 0.26)
  } else {
    const round = id === "table-white" || id === "table-side"
    edged(0, 0, width, depth, fill, r * (round ? 0.5 : 0.09))
    if (id === "table-writing")
      panel(width * 0.22, 0, trim, depth * 0.85, ink, 0)
  }
  return group
}
