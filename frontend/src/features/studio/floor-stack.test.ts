// @vitest-environment happy-dom
import * as THREE from "three"
import { describe, expect, it } from "vite-plus/test"

import { sampleProject } from "./data"
import { buildFloorGhosts, floorGhosts } from "./floor-stack"
import { addFloor, switchFloor } from "./floors"

function stacked() {
  const { project, floorId } = addFloor(structuredClone(sampleProject), {
    copyOutline: true,
  })
  return { project, upper: floorId, height: sampleProject.room!.wallHeight }
}

describe("floor stack in 3D", () => {
  it("has nothing to ghost in a one-floor project", () => {
    expect(floorGhosts(sampleProject)).toEqual([])
    expect(buildFloorGhosts([], sampleProject.room)).toBeNull()
  })

  it("places other floors at their elevation relative to the selected floor", () => {
    const { project, upper, height } = stacked()
    const onUpper = switchFloor(project, upper)
    const ghosts = floorGhosts(onUpper)
    expect(ghosts.map((ghost) => ghost.offset)).toEqual([-height])

    const group = buildFloorGhosts(ghosts, onUpper.room)!
    const [lower] = group.children
    expect(lower.userData.floorId).toBe("floor-1")
    expect(lower.position.y).toBeCloseTo(-height)

    expect(floorGhosts(project).map((ghost) => ghost.offset)).toEqual([height])
  })

  it("draws ghosts faded and out of reach of pointer picking", () => {
    const { project } = stacked()
    const group = buildFloorGhosts(floorGhosts(project), project.room)!
    const meshes: THREE.Mesh[] = []
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) meshes.push(object)
    })
    expect(meshes.length).toBeGreaterThan(0)
    for (const mesh of meshes) {
      const materials = [mesh.material].flat()
      expect(materials.every((material) => material.transparent)).toBe(true)
      expect(materials.every((material) => material.opacity < 0.5)).toBe(true)
    }
    const raycaster = new THREE.Raycaster(
      new THREE.Vector3(0, 10, 0),
      new THREE.Vector3(0, -1, 0)
    )
    group.updateMatrixWorld(true)
    expect(raycaster.intersectObject(group, true)).toEqual([])
  })
})
