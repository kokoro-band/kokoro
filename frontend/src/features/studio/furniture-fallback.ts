import * as THREE from "three"

import { makeFurnitureFromParts } from "./furniture-parts"
import poangProfile from "./poang-profile.json"

import type { CatalogItem, Furniture } from "./types"

export function addBox(
  group: THREE.Group,
  size: [number, number, number],
  position: [number, number, number],
  color: string
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(...size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8 })
  )
  mesh.position.set(...position)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

function addCorkStool(group: THREE.Group, color: string) {
  // The cork seat and three splayed legs use the profile in the Blender asset.
  const profile = [
    [0, 0.47],
    [0.172, 0.47],
    [0.193, 0.482],
    [0.2, 0.517],
    [0.19, 0.545],
    [0.176, 0.55],
    [0, 0.55],
  ].map(([radius, height]) => new THREE.Vector2(radius, height))
  const seat = new THREE.Mesh(
    new THREE.LatheGeometry(profile, 16),
    new THREE.MeshStandardMaterial({ color, roughness: 0.94 })
  )
  seat.castShadow = seat.receiveShadow = true
  group.add(seat)
  const beech = new THREE.MeshStandardMaterial({
    color: "#A68162",
    roughness: 0.8,
  })
  const upright = new THREE.Vector3(0, 1, 0)
  function rod(
    from: THREE.Vector3,
    to: THREE.Vector3,
    base: number,
    top: number
  ) {
    const axis = to.clone().sub(from)
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(top, base, axis.length(), 8),
      beech
    )
    mesh.position.copy(from).lerp(to, 0.5)
    mesh.quaternion.setFromUnitVectors(upright, axis.normalize())
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  const footrests = []
  for (let i = 0; i < 3; i++) {
    const angle = (i * 2 * Math.PI) / 3 + Math.PI / 2
    const point = (radius: number, height: number) =>
      new THREE.Vector3(
        radius * Math.cos(angle),
        height,
        -radius * Math.sin(angle)
      )
    rod(point(0.185, 0.012), point(0.106, 0.49), 0.023, 0.032)
    footrests.push(point(0.156, 0.18))
  }
  for (let i = 0; i < 3; i++)
    rod(footrests[i], footrests[(i + 1) % 3], 0.013, 0.013)
}

function addTrestleTable(
  group: THREE.Group,
  width: number,
  depth: number,
  color: string
) {
  const oak = "#936943"
  addBox(group, [width, 0.055, depth], [0, 0.7125, 0], color)
  addBox(group, [width * 0.68, 0.092, 0.07], [0, 0.29, 0], oak)
  for (const x of [-width * 0.33, width * 0.33]) {
    addBox(group, [0.085, 0.082, depth * 0.59], [x, 0.29, 0], oak)
    addBox(group, [0.133, 0.083, depth * 0.78], [x, 0.0415, 0], oak)
    for (const side of [-1, 1]) {
      const leg = addBox(
        group,
        [0.115, 0.66, 0.082],
        [x, 0.377, side * depth * 0.245],
        oak
      )
      leg.rotation.x = -side * 0.18
    }
  }
}

function addDiningBench(
  group: THREE.Group,
  width: number,
  depth: number,
  color: string
) {
  const oak = "#AD845E"
  addBox(group, [width, 0.104, depth], [0, 0.408, 0], color)
  addBox(group, [width - 0.045, 0.075, depth - 0.025], [0, 0.348, 0], oak)
  addBox(group, [width * 0.79, 0.063, 0.055], [0, 0.144, 0], oak)
  for (const x of [-width * 0.4, width * 0.4]) {
    addBox(group, [0.057, 0.054, depth * 0.66], [x, 0.144, 0], oak)
    for (const z of [-depth * 0.31, depth * 0.31])
      addBox(group, [0.063, 0.347, 0.063], [x, 0.1735, z], oak)
  }
}

export function makeFallbackModel(item: Furniture, catalogItem?: CatalogItem) {
  const group = new THREE.Group()
  if (item.size) {
    // 사진으로 잰 가구는 모양을 모르므로 잰 크기 그대로의 상자로 둡니다.
    const { width, depth, height } = item.size
    addBox(group, [width, height, depth], [0, height / 2, 0], item.color)
    return group
  }
  const width = catalogItem?.width ?? 0.6
  const depth = catalogItem?.depth ?? 0.6

  const authored = makeFurnitureFromParts(item.catalogId, item.color)
  if (authored) {
    group.add(authored)
  } else if (item.catalogId === "table-dining") {
    addTrestleTable(group, width, depth, item.color)
  } else if (item.catalogId === "chair-bench") {
    addDiningBench(group, width, depth, item.color)
  } else if (item.catalogId === "chair-stool") {
    addCorkStool(group, item.color)
  } else if (item.category === "소파") {
    addBox(group, [width, 0.35, depth], [0, 0.38, 0], item.color)
    addBox(group, [width, 0.5, 0.18], [0, 0.73, -depth / 2 + 0.08], item.color)
    addBox(group, [0.15, 0.5, depth], [-width / 2 + 0.07, 0.6, 0], item.color)
    addBox(group, [0.15, 0.5, depth], [width / 2 - 0.07, 0.6, 0], item.color)
    for (const x of [-width / 2 + 0.15, width / 2 - 0.15]) {
      for (const z of [-depth / 2 + 0.12, depth / 2 - 0.12])
        addBox(group, [0.06, 0.22, 0.06], [x, 0.11, z], "#55463B")
    }
  } else if (item.category === "테이블") {
    if (item.catalogId === "table-white") {
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(width / 2, width / 2, 0.08, 40),
        new THREE.MeshStandardMaterial({ color: item.color })
      )
      top.position.y = 0.6
      top.castShadow = true
      group.add(top)
      addBox(group, [0.15, 0.55, 0.15], [0, 0.28, 0], "#C3B9AC")
    } else {
      addBox(group, [width, 0.08, depth], [0, 0.48, 0], item.color)
      for (const x of [-width / 2 + 0.12, width / 2 - 0.12]) {
        for (const z of [-depth / 2 + 0.1, depth / 2 - 0.1])
          addBox(group, [0.06, 0.46, 0.06], [x, 0.23, z], "#8D633E")
      }
    }
  } else if (item.catalogId === "ikea-19240788") {
    for (const part of poangProfile) {
      const shape = new THREE.Shape(
        part.profile.map(([depth, height]) => new THREE.Vector2(depth, height))
      )
      for (const center of part.centers) {
        const mesh = new THREE.Mesh(
          new THREE.ExtrudeGeometry(shape, {
            depth: part.width,
            bevelEnabled: false,
          }),
          new THREE.MeshStandardMaterial({
            color: part.material === "cloth" ? item.color : "#D7BA89",
            roughness: 0.8,
          })
        )
        mesh.rotation.y = -Math.PI / 2
        mesh.position.x = center + part.width / 2
        mesh.castShadow = mesh.receiveShadow = true
        group.add(mesh)
      }
    }
  } else if (item.category === "의자") {
    addBox(group, [width, 0.12, depth], [0, 0.48, 0], item.color)
    addBox(group, [width, 0.55, 0.12], [0, 0.78, -depth / 2 + 0.06], item.color)
    for (const x of [-0.24, 0.24]) {
      for (const z of [-0.23, 0.23])
        addBox(group, [0.045, 0.45, 0.045], [x, 0.23, z], "#53493E")
    }
  } else if (item.category === "침대") {
    addBox(group, [width, 0.24, depth], [0, 0.17, 0], "#967659")
    addBox(
      group,
      [width * 0.98, 0.2, depth * 0.94],
      [0, 0.39, 0.02],
      item.color
    )
    addBox(group, [width, 0.7, 0.06], [0, 0.35, -depth / 2 + 0.03], item.color)
  } else if (item.category === "수납") {
    const height =
      catalogItem?.commerce?.height ??
      (item.catalogId === "storage-media"
        ? 0.5
        : item.catalogId === "storage-open"
          ? 1.6
          : 0.9)
    const panel = Math.min(0.04, width / 8, depth / 8)
    for (const side of [-1, 1]) {
      addBox(
        group,
        [panel, height, depth],
        [(side * (width - panel)) / 2, height / 2, 0],
        item.color
      )
    }
    for (const level of [panel / 2, height / 2, height - panel / 2]) {
      addBox(group, [width, panel, depth], [0, level, 0], item.color)
    }
    if (
      item.catalogId === "ikea-70351886" ||
      item.catalogId === "ikea-50351892"
    ) {
      const opening = (height - 3 * panel) / 2
      for (const y of [panel + opening / 2, height - panel - opening / 2]) {
        addBox(group, [panel, opening, depth], [0, y, 0], item.color)
      }
    }
  } else if (item.catalogId === "lamp-arc") {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.22, 0.05, 24),
      new THREE.MeshStandardMaterial({ color: "#57534D" })
    )
    base.position.y = 0.03
    group.add(base)
    addBox(group, [0.035, 1.45, 0.035], [0, 0.74, 0], "#57534D")
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.28, 0.3, 32, 1, true),
      new THREE.MeshStandardMaterial({
        color: item.color,
        side: THREE.DoubleSide,
      })
    )
    shade.position.y = 1.48
    group.add(shade)
  } else {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.15, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: "#C1AD94" })
    )
    pot.position.y = 0.18
    pot.castShadow = true
    group.add(pot)
    addBox(group, [0.04, 0.75, 0.04], [0, 0.65, 0], "#756348")
    for (const [x, y, z, radius] of [
      [0, 1.05, 0, 0.3],
      [-0.18, 0.8, 0.08, 0.23],
      [0.18, 0.85, -0.08, 0.23],
    ]) {
      const leaves = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 16, 12),
        new THREE.MeshStandardMaterial({ color: item.color, roughness: 1 })
      )
      leaves.position.set(x, y, z)
      leaves.scale.y = 1.25
      leaves.castShadow = true
      group.add(leaves)
    }
  }

  // Width/depth define the footprint even when a decorative mesh is wider.
  const size = new THREE.Box3()
    .setFromObject(group)
    .getSize(new THREE.Vector3())
  group.scale.set(width / size.x, 1, depth / size.z)
  return group
}
