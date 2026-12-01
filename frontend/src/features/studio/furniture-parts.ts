import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"

import bedroom from "./bedroom-parts.json"
import entryway from "./entryway-parts.json"
import rugs from "./rug-parts.json"
import fixtures from "./fixture-parts.json"
import partsById from "./retail-table-parts.json"

interface FurniturePart {
  label: string
  path?: number[][]
  stretch?: number[]
  segments?: number
  tilt?: number
  box?: number[]
  profile?: number[][]
  bar?: number[][]
  radius?: number
  x?: number[]
  y?: number[]
  z?: number[]
  color?: string
  emissive?: string
  radial?: { axis: string; count: number; center: number[] }
  panel?: number[][]
  thickness?: number
  rough?: number
  opacity?: number
  metal?: number
}

const recipes = new Map<string, FurniturePart[]>(
  Object.entries({
    ...partsById,
    ...fixtures,
    ...rugs,
    ...bedroom,
    ...entryway,
  })
)

export function hasAuthoredPlanParts(id: string) {
  return Object.hasOwn(bedroom, id) || Object.hasOwn(entryway, id)
}

function partGeometry(part: FurniturePart) {
  if (part.panel) {
    const shape = new THREE.Shape(
      part.panel.map(([x, y]) => new THREE.Vector2(x, y))
    )
    const depth = part.thickness!
    const panel = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
    })
    panel.translate(0, 0, -depth / 2)
    return panel.rotateX(THREE.MathUtils.degToRad(part.tilt ?? 0))
  }
  if (part.box) {
    const [width, height, depth] = part.box
    return new THREE.BoxGeometry(width, height, depth)
  }
  if (part.profile) {
    const profile = new THREE.LatheGeometry(
      part.profile.map(([radius, height]) => new THREE.Vector2(radius, height)),
      part.segments ?? 64
    )
    if (part.stretch) {
      const [x, y, z] = part.stretch
      profile.scale(x, y, z)
    }
    if (part.tilt) profile.rotateX(THREE.MathUtils.degToRad(part.tilt))
    return profile
  }
  if (part.path) {
    const segments = part.path
      .slice(1)
      .map((end, index) =>
        barGeometry([part.path![index], end], part.radius!, part.segments)
      )
    const joined = mergeGeometries(segments)
    for (const segment of segments) segment.dispose()
    return joined
  }
  return barGeometry(part.bar!, part.radius!, part.segments)
}

function barGeometry(points: number[][], radius: number, sides = 12) {
  const [start, end] = points.map((point) =>
    new THREE.Vector3().fromArray(point)
  )
  const axis = end.clone().sub(start)
  const geometry = new THREE.CylinderGeometry(
    radius,
    radius,
    axis.length(),
    sides
  )
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      axis.normalize()
    )
  )
  const center = start.add(end).multiplyScalar(0.5)
  return geometry.translate(center.x, center.y, center.z)
}

export function makeFurnitureFromParts(id: string, color: string) {
  const parts = recipes.get(id)
  if (!parts) return
  const model = new THREE.Group()
  for (const part of parts) {
    const source = partGeometry(part)
    const copies: THREE.BufferGeometry[] = []
    for (const x of part.x ?? [0]) {
      for (const y of part.y ?? [0]) {
        for (const z of part.z ?? [0])
          copies.push(source.clone().translate(x, y, z))
      }
    }
    if (part.radial) {
      const { axis, count, center } = part.radial
      const originals = [...copies]
      const direction =
        axis === "y" ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1)
      const [cx, cy, cz] = center
      for (let i = 1; i < count; i++) {
        const rotation = new THREE.Matrix4().makeRotationAxis(
          direction,
          (2 * Math.PI * i) / count
        )
        for (const original of originals)
          copies.push(
            original
              .clone()
              .translate(-cx, -cy, -cz)
              .applyMatrix4(rotation)
              .translate(cx, cy, cz)
          )
      }
    }
    // Each repeated lattice strip shares one draw call with its neighbours.
    const geometry = mergeGeometries(copies)
    source.dispose()
    for (const copy of copies) copy.dispose()
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshStandardMaterial({
        color: part.color ?? color,
        emissive: part.emissive ?? 0,
        roughness: part.rough ?? (part.metal ? 0.4 : 0.65),
        metalness: part.metal ?? 0,
        transparent: part.opacity !== undefined,
        opacity: part.opacity ?? 1,
        depthWrite: part.opacity === undefined,
      })
    )
    mesh.castShadow = part.opacity === undefined
    mesh.receiveShadow = true
    model.add(mesh)
  }
  return model
}
