import * as THREE from "three"
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js"

import type { Furniture } from "@/features/studio/types"

export function createFloorGrain() {
  const size = 256
  const pixels = new Uint8Array(size * size * 4)
  const shades = [219, 233, 224, 238, 216, 230]
  for (let y = 0; y < size; y++) {
    const plank = Math.floor((y / size) * shades.length)
    for (let x = 0; x < size; x++) {
      const seam =
        Math.floor((y / size) * shades.length) !==
          Math.floor((((y + size - 1) % size) / size) * shades.length) ||
        (x + plank * 91) % size === 0
      const grain = Math.sin(y * 1.8 + 1.6 * Math.sin((x * Math.PI) / 128))
      const value = shades[plank] + grain * 6 - (seam ? 20 : 0)
      const i = (y * size + x) * 4
      pixels.set([value, value - 3, value - 7, 255], i)
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.colorSpace = THREE.SRGBColorSpace
  // The room slab already uses metre-based UVs.
  texture.repeat.set(0.74, 1)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

export function createFabricGrain() {
  const size = 128
  const pixels = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = 207 + ((x ^ y) & 1) * 18 + ((x * 73 + y * 151) % 24)
      pixels.set([grain, grain, grain, 255], (y * size + x) * 4)
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(3, 3)
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function tuneFurnitureMaterials(
  root: THREE.Group,
  item: Furniture,
  fabric: THREE.Texture,
  clonedResources: Set<THREE.Material | THREE.BufferGeometry>,
  register: (material: THREE.MeshStandardMaterial, intensity: number) => void,
  shades: Set<THREE.MeshStandardMaterial>
) {
  const clones = new Map<THREE.Material, THREE.Material>()
  root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh)) return
    mesh.castShadow = mesh.receiveShadow = true
    const materials = Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]
    if (
      mesh.userData.sharedAsset &&
      item.category === "소파" &&
      materials.every((material) => material.name === "carpet")
    ) {
      const geometry = mesh.geometry.index
        ? mesh.geometry
        : mesh.geometry.clone()
      mesh.geometry = toCreasedNormals(geometry)
      clonedResources.add(mesh.geometry)
    }
    const tune = (original: THREE.Material) => {
      const existing = clones.get(original)
      if (existing) return existing
      const material = mesh.userData.sharedAsset ? original.clone() : original
      clones.set(original, material)
      if (material !== original) clonedResources.add(material)
      if (!(material instanceof THREE.MeshStandardMaterial)) return material
      const upholstery =
        item.category === "소파" &&
        (material.name === "carpet" ||
          material.color.equals(new THREE.Color(item.color)))
      if (upholstery) {
        material.color.set(item.color)
        material.roughness = 0.92
        if (mesh.geometry.hasAttribute("uv")) {
          material.map ??= fabric
          if (!material.bumpMap) {
            material.bumpMap = fabric
            material.bumpScale = 0.014
          }
        }
      }
      if (
        item.catalogId.startsWith("lamp") &&
        (/lamp|shade|bulb/i.test(material.name) ||
          material.emissive.getHex() !== 0 ||
          mesh.geometry instanceof THREE.ConeGeometry)
      ) {
        material.emissive.set("#FFCF96")
        shades.add(material)
      }
      register(material, upholstery ? 0.53 : 0.78)
      return material
    }
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(tune)
      : tune(mesh.material)
  })
}
