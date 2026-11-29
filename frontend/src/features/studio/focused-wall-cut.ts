import * as THREE from "three"
import type { WallFace } from "./room-finishes"
import type { Point2, Wall } from "./types"

const sill = 0.28

/** Keep the exposed edge solid and leave the door hinge and material pick target in place. */
export class FocusedWallCut {
  private readonly boundaries: {
    face: WallFace
    normal: Point2
    lowered?: boolean
    parts: ((lower: boolean) => void)[]
  }[]

  constructor(faces: WallFace[]) {
    this.boundaries = faces.map((face) => {
      const dx = face.wall.b[0] - face.wall.a[0],
        dz = face.wall.b[1] - face.wall.a[1]
      const length = Math.hypot(dx, dz)
      return {
        face,
        normal: [(face.side * dz) / length, (-face.side * dx) / length],
        parts: [],
      }
    })
  }

  /** Only the length shared by the selected polygon is allowed to change. */
  intervals(wall: Wall, from: number, to: number) {
    const cuts = [from, to]
    for (const { face } of this.boundaries) {
      if (face.wall !== wall) continue
      for (const end of [face.from, face.to])
        if (end > from && end < to) cuts.push(end)
    }
    const ordered = [...new Set(cuts)].sort((a, b) => a - b)
    return ordered.slice(1).map((end, i) => [ordered[i], end] as const)
  }

  track(wall: Wall, at: number, object: THREE.Object3D) {
    const boundary = this.boundaries.find(
      ({ face }) => face.wall === wall && at >= face.from && at <= face.to
    )
    if (!boundary) return
    object.traverse((mesh) => {
      if (!(mesh instanceof THREE.Mesh)) return
      mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox as THREE.Box3
      const y = mesh.position.y,
        scale = mesh.scale.y,
        layers = mesh.layers.mask
      const bottom = box.min.y * scale + y,
        top = box.max.y * scale + y
      if (top <= sill) return
      const uv = mesh.geometry.getAttribute("uv")
      const normals = mesh.geometry.getAttribute("normal")
      // A cropped door still shows the same metres of oak grain.
      const verticalUV =
        mesh.material.map && bottom < sill && uv && normals
          ? Array.from({ length: uv.count }, (_, i) => i)
              .filter((i) => Math.abs(normals.getY(i)) < 0.5)
              .map((i) => [i, uv.getY(i)] as const)
          : []

      boundary.parts.push((lower) => {
        const visible = !lower || bottom < sill
        mesh.visible = visible
        mesh.layers.mask = visible ? layers : 0 // Three raycasters also visit invisible meshes.
        const fraction = lower
          ? Math.max(0, (sill - bottom) / (top - bottom))
          : 1
        for (const [index, v] of verticalUV) uv.setY(index, v * fraction)
        if (verticalUV.length) uv.needsUpdate = true
        mesh.scale.y = scale * fraction
        mesh.position.y =
          lower && !visible ? sill : bottom - box.min.y * mesh.scale.y
      })
    })
  }

  update(x: number, z: number) {
    for (const boundary of this.boundaries) {
      const { face, normal } = boundary
      const towardViewer =
        (x - face.wall.a[0]) * normal[0] + (z - face.wall.a[1]) * normal[1]
      const lower = towardViewer > 0.04
      if (boundary.lowered === lower) continue
      boundary.lowered = lower
      for (const apply of boundary.parts) apply(lower)
    }
  }
}
