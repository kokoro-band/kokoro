import * as THREE from "three"
import { PLYLoader } from "three/addons/loaders/PLYLoader.js"
import lever from "./door-lever.ply?raw"

/** The spindle is the origin. The grip points toward the hinge along negative X. */
export function makeDoorLever() {
  const geometry = new PLYLoader().parse(lever)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: "#766c60",
      metalness: 0.48,
      roughness: 0.38,
    })
  )
  mesh.castShadow = true
  return mesh
}
