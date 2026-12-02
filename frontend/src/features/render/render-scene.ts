import * as THREE from "three"
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js"
import { BokehPass } from "three/addons/postprocessing/BokehPass.js"

import { catalog } from "@/features/studio/data"
import { roomCenter } from "@/features/studio/house-navigation"
import { makeFallbackModel } from "@/features/studio/furniture-fallback"
import {
  furnitureElevation,
  upgradeFurnitureModel,
} from "@/features/studio/furniture-models"
import { buildRoomGroup, isInsideRoom } from "@/features/studio/room-geometry"
import { planFurnitureSync } from "@/features/studio/scene-furniture-sync"
import type { Furniture, Project, RoomModel } from "@/features/studio/types"
import {
  kelvinToRgb,
  poseForward,
  solarPosition,
  sunDirection,
  sunTemperature,
  type RenderSettings,
  type Resolution,
} from "./render-math"

import {
  createFabricGrain,
  createFloorGrain,
  tuneFurnitureMaterials,
} from "./render-materials"

const shadowMapSizes: Record<Resolution, number> = {
  standard: 2048,
  HD: 2048,
  FHD: 2048,
  QHD: 2048,
  "2k": 4096,
  "4k": 4096,
}
const lampTemperature = 2700
let areaLightUniformsReady = false

function fitSunShadow(sun: THREE.DirectionalLight, house: THREE.Box3) {
  const camera = sun.shadow.camera
  sun.updateMatrixWorld()
  sun.target.updateMatrixWorld()
  sun.shadow.updateMatrices(sun)
  const projected = new THREE.Box3()
  for (const x of [house.min.x, house.max.x]) {
    for (const y of [house.min.y, house.max.y]) {
      for (const z of [house.min.z, house.max.z]) {
        projected.expandByPoint(
          new THREE.Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse)
        )
      }
    }
  }
  const padding = 0.25
  camera.left = projected.min.x - padding
  camera.right = projected.max.x + padding
  camera.bottom = projected.min.y - padding
  camera.top = projected.max.y + padding
  camera.near = Math.max(0.05, -projected.max.z - padding)
  camera.far = -projected.min.z + padding
  camera.updateProjectionMatrix()
}

function windowLights(room: RoomModel | undefined) {
  const lights: { light: THREE.RectAreaLight; inward: THREE.Vector3 }[] = []
  if (!room) return lights
  for (const opening of room.openings) {
    if (opening.type !== "window") continue
    const wall = room.walls.find(({ id }) => id === opening.wallId)
    if (!wall) continue
    const tangent = new THREE.Vector3(
      wall.b[0] - wall.a[0],
      0,
      wall.b[1] - wall.a[1]
    )
    if (!tangent.lengthSq()) continue
    tangent.normalize()
    const center = new THREE.Vector3(
      wall.a[0] - room.bounds.width / 2,
      (opening.bottom + opening.top) / 2,
      wall.a[1] - room.bounds.depth / 2
    ).addScaledVector(tangent, (opening.from + opening.to) / 2)
    const inward = new THREE.Vector3(-tangent.z, 0, tangent.x)
    const offset = wall.thickness / 2 + 0.02
    const forward = isInsideRoom(
      room,
      center.x + inward.x * offset,
      center.z + inward.z * offset
    )
    const back = isInsideRoom(
      room,
      center.x - inward.x * offset,
      center.z - inward.z * offset
    )
    if (forward === back) continue
    if (back) inward.negate()
    const light = new THREE.RectAreaLight(
      "#FFFFFF",
      0,
      Math.max(0.05, opening.to - opening.from - 0.1),
      Math.max(0.05, opening.top - opening.bottom - 0.1)
    )
    light.position.copy(center).addScaledVector(inward, offset)
    light.lookAt(light.position.clone().add(inward))
    lights.push({ light, inward })
  }
  return lights
}

function makeFurnitureModel(
  item: Furniture,
  bounds: { width: number; depth: number },
  wallHeight: number
) {
  const group = new THREE.Group()
  const catalogItem = catalog.find((entry) => entry.id === item.catalogId)
  group.add(makeFallbackModel(item, catalogItem))
  group.position.y = furnitureElevation(catalogItem, wallHeight)
  group.userData.furnitureId = item.id
  group.position.set(
    item.x - bounds.width / 2,
    group.position.y,
    item.z - bounds.depth / 2
  )
  group.rotation.y = -THREE.MathUtils.degToRad(item.rotation)
  return { group, catalogItem }
}

function needsCeiling(settings: RenderSettings, room: RoomModel) {
  if (settings.view === "panorama") return true
  if (settings.view !== "firstPerson") return false
  const { x, z, height } = settings.pose
  return (
    !settings.currentCamera ||
    (height < room.wallHeight && isInsideRoom(room, x, z))
  )
}

export function isLamp(item: Furniture) {
  return item.catalogId.startsWith("lamp")
}

/**
 * Builds a render-only scene for a project. Furniture starts as the editable
 * fallback and `ready` resolves once the GLB models that load have replaced it.
 */
export function createRenderScene(
  project: Project,
  settings: RenderSettings,
  {
    loadModels = true,
    renderer,
  }: { loadModels?: boolean; renderer?: THREE.WebGLRenderer } = {}
) {
  const room = project.room
  const bounds = room?.bounds ?? project.dimensions
  const height = room?.wallHeight ?? project.dimensions.height
  const span = Math.max(bounds.width, bounds.depth)
  const wallMargin = Math.max(
    0.15,
    ...(room?.walls.map(({ thickness }) => thickness / 2) ?? [])
  )
  const house = new THREE.Box3(
    new THREE.Vector3(
      -bounds.width / 2 - wallMargin,
      -0.12,
      -bounds.depth / 2 - wallMargin
    ),
    new THREE.Vector3(
      bounds.width / 2 + wallMargin,
      height,
      bounds.depth / 2 + wallMargin
    )
  )
  const scene = new THREE.Scene()
  let disposed = false
  let autoFocus = false

  const environment = renderer ? createEnvironment(renderer) : null
  scene.environment = environment?.texture ?? null
  const floorGrain = createFloorGrain()
  const fabric = createFabricGrain()
  const managedTextures = new Set([floorGrain, fabric, scene.environment])
  const clonedResources = new Set<THREE.Material | THREE.BufferGeometry>()
  const environmentMaterials = new Map<THREE.MeshStandardMaterial, number>()
  const shades = new Set<THREE.MeshStandardMaterial>()
  let lightingOn = false

  function updateEnvironmentMaterial(
    material: THREE.MeshStandardMaterial,
    reflectance: number
  ) {
    if (material.envMap === scene.environment) {
      material.envMapIntensity = reflectance * scene.environmentIntensity
      material.envMapRotation.copy(scene.environmentRotation)
    }
  }

  function register(material: THREE.MeshStandardMaterial, reflectance: number) {
    // Three substitutes scene.environmentIntensity when envMap is null.
    material.envMap ??= scene.environment
    environmentMaterials.set(material, reflectance)
    updateEnvironmentMaterial(material, reflectance)
  }

  function disposeObject(root: THREE.Object3D) {
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    root.traverse((object) => {
      if (object.userData.sharedAsset) return
      if (
        object instanceof THREE.Mesh ||
        object instanceof THREE.LineSegments ||
        object instanceof THREE.Sprite
      ) {
        if (!(object instanceof THREE.Sprite)) geometries.add(object.geometry)
        for (const material of Array.isArray(object.material)
          ? object.material
          : [object.material]) {
          materials.add(material)
          for (const value of Object.values(material)) {
            if (value instanceof THREE.Texture && !managedTextures.has(value))
              textures.add(value)
          }
        }
      }
    })
    for (const geometry of geometries) geometry.dispose()
    for (const texture of textures) texture.dispose()
    for (const material of materials) {
      if (material instanceof THREE.MeshStandardMaterial) {
        environmentMaterials.delete(material)
        shades.delete(material)
      }
      material.dispose()
    }
  }

  const roomGroup = room ? buildRoomGroup(room, "vr") : new THREE.Group()
  const defaultFloor = room
    ? roomGroup.children.find(
        (object) =>
          object instanceof THREE.Mesh &&
          object.geometry instanceof THREE.ExtrudeGeometry
      )
    : new THREE.Mesh(
        new THREE.BoxGeometry(bounds.width, 0.12, bounds.depth),
        new THREE.MeshStandardMaterial({ color: "#E4E6EB", roughness: 0.9 })
      )
  if (!room && defaultFloor) {
    defaultFloor.position.y = -0.06
    roomGroup.add(defaultFloor)
  }
  const ceiling = roomGroup.children.find(
    (object) =>
      object instanceof THREE.Mesh &&
      object.geometry instanceof THREE.ShapeGeometry &&
      object.position.y === height
  )
  const editorOnly: THREE.Object3D[] = []
  const processed = new Set<THREE.Material>()
  roomGroup.traverse((object) => {
    if (object instanceof THREE.Sprite || object instanceof THREE.GridHelper)
      editorOnly.push(object)
    if (
      !(object instanceof THREE.Mesh) ||
      !(object.material instanceof THREE.MeshStandardMaterial)
    )
      return
    const { material } = object
    object.receiveShadow = true
    object.castShadow =
      !material.transparent &&
      !object.userData.finishKind &&
      object !== defaultFloor
    if (processed.has(material)) return
    processed.add(material)
    if (object === defaultFloor && room) {
      material.map = floorGrain
      material.roughness = 0.75
    } else if (object === ceiling) {
      material.color.set("#EEE5D7")
    } else if (material.transparent) {
      material.opacity = 0.16
      material.roughness = 0.32
    }
    const floor =
      object === defaultFloor || object.userData.finishKind === "floor"
    register(material, floor ? 0.77 : material.transparent ? 0.9 : 0.48)
  })
  for (const object of editorOnly) {
    object.removeFromParent()
    disposeObject(object)
  }
  scene.add(roomGroup)

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(span * 4, 48),
    new THREE.MeshStandardMaterial({ color: "#E6E2DC", roughness: 1 })
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  ground.receiveShadow = true
  scene.add(ground)

  const furnitureGroup = new THREE.Group()
  scene.add(furnitureGroup)
  const loads: Promise<unknown>[] = []
  function tuneFurniture(group: THREE.Group, item: Furniture) {
    tuneFurnitureMaterials(
      group,
      item,
      fabric,
      clonedResources,
      register,
      shades
    )
    for (const material of shades)
      material.emissiveIntensity = lightingOn ? 2.8 : 0
  }

  for (const item of planFurnitureSync(new Map(), project.furniture).rebuild) {
    const { group, catalogItem } = makeFurnitureModel(
      item,
      bounds,
      room?.wallHeight ?? project.dimensions.height
    )
    furnitureGroup.add(group)
    tuneFurniture(group, item)
    if (loadModels && catalogItem) {
      loads.push(
        upgradeFurnitureModel(
          group,
          catalogItem,
          () => !disposed,
          disposeObject,
          () => tuneFurniture(group, item)
        )
      )
    }
  }

  const hemisphere = new THREE.HemisphereLight("#FFFFFF", "#D8CFC4", 0.2)
  scene.add(hemisphere)
  const sun = new THREE.DirectionalLight("#FFF8F0", 4)
  sun.castShadow = true
  sun.shadow.bias = -0.00012
  sun.shadow.normalBias = 0.012
  sun.shadow.radius = 2.5
  scene.add(sun, sun.target)

  const windows = windowLights(room)
  if (renderer && windows.length && !areaLightUniformsReady) {
    RectAreaLightUniformsLib.init()
    areaLightUniformsReady = true
  }
  for (const { light } of windows) scene.add(light)

  const lampLights = project.furniture.filter(isLamp).map((item) => {
    const light = new THREE.PointLight(
      new THREE.Color(...kelvinToRgb(lampTemperature)),
      16,
      6,
      2
    )
    const definition = catalog.find((entry) => entry.id === item.catalogId)
    const lampY =
      definition?.height === undefined
        ? 1.45
        : furnitureElevation(
            definition,
            room?.wallHeight ?? project.dimensions.height
          ) +
          (definition.placement === "ceiling" ? 0 : definition.height * 0.78)
    light.position.set(
      item.x - bounds.width / 2,
      lampY,
      item.z - bounds.depth / 2
    )
    scene.add(light)
    return light
  })

  const roomLights = (room?.rooms.map(roomCenter) ?? []).map(([x, z]) => {
    const light = new THREE.PointLight(
      new THREE.Color(...kelvinToRgb(lampTemperature)),
      14,
      6,
      2
    )
    light.position.set(
      x - bounds.width / 2,
      Math.max(0.3, height - 0.55),
      z - bounds.depth / 2
    )
    scene.add(light)
    return light
  })

  const background = new THREE.Color()
  scene.background = background

  function update(next: RenderSettings) {
    autoFocus = next.autoFocus && next.view !== "panorama"
    if (ceiling && room) ceiling.visible = needsCeiling(next, room)

    const { elevation } = solarPosition(next.sun.month, next.sun.hour)
    const daylight = THREE.MathUtils.clamp(elevation / 25, 0, 1)
    const [dx, dy, dz] = sunDirection(
      next.sun.month,
      next.sun.hour,
      next.environment.rotation
    )
    house.getCenter(sun.target.position)
    sun.position
      .set(dx, dy, dz)
      .multiplyScalar(house.getSize(new THREE.Vector3()).length())
    sun.position.add(sun.target.position)
    fitSunShadow(sun, house)
    sun.intensity =
      elevation > 0
        ? next.sun.intensity *
          4.4 *
          THREE.MathUtils.smoothstep(elevation, 0, 12)
        : 0
    sun.color.setRGB(
      ...kelvinToRgb(sunTemperature(elevation)),
      THREE.SRGBColorSpace
    )
    sun.visible = sun.intensity > 0
    const requestedMapSize =
      next.quality === "고품질"
        ? 4096
        : next.quality === "빠르게"
          ? 2048
          : shadowMapSizes[next.resolution]
    const mapSize = Math.min(
      requestedMapSize,
      renderer?.capabilities?.maxTextureSize ?? requestedMapSize
    )
    if (sun.shadow.mapSize.x !== mapSize) {
      sun.shadow.mapSize.set(mapSize, mapSize)
      sun.shadow.map?.dispose()
      sun.shadow.map = null
    }

    const sky = new THREE.Color().setRGB(
      ...kelvinToRgb(next.environment.temperature),
      THREE.SRGBColorSpace
    )
    const nightSky = new THREE.Color("#96ABDB")
    sky.lerp(nightSky, 1 - daylight)
    const [skyX, skyZ] = poseForward(next.environment.rotation)
    hemisphere.position.set(skyX * 0.45, 1, skyZ * 0.45)
    hemisphere.color.copy(sky)
    hemisphere.groundColor.copy(sky).multiply(new THREE.Color("#DDCBB7"))
    hemisphere.intensity = next.environment.intensity * (0.19 + 0.12 * daylight)
    scene.environmentIntensity =
      next.environment.intensity * (0.32 + 0.43 * daylight)
    scene.environmentRotation.y = THREE.MathUtils.degToRad(
      next.environment.rotation
    )
    for (const [material, reflectance] of environmentMaterials)
      updateEnvironmentMaterial(material, reflectance)
    background.copy(sky).multiplyScalar(0.045 + 0.75 * daylight)
    ground.material.color.set(daylight ? "#E6E2DC" : "#606E8A")

    const solarDirection = new THREE.Vector3(dx, dy, dz)
    for (const { light, inward } of windows) {
      const facingSun = Math.max(0, -inward.dot(solarDirection))
      light.color.copy(sky)
      light.intensity =
        next.environment.intensity * daylight * (3.2 + 4.2 * facingSun)
      light.visible = light.intensity > 0
    }

    lightingOn = next.furnitureLighting
    for (const light of lampLights) light.visible = lightingOn
    for (const material of shades)
      material.emissiveIntensity = lightingOn ? 2.8 : 0
    for (const light of roomLights) light.visible = next.preset === "night"
  }
  update(settings)

  return {
    scene,
    sun,
    hemisphere,
    lampLights,
    get hasEmissiveShades() {
      return lightingOn && shades.size > 0
    },
    get focusTargets() {
      return [roomGroup, furnitureGroup]
    },
    createFocusPass(camera: THREE.PerspectiveCamera) {
      if (!autoFocus) return null
      scene.updateMatrixWorld(true)
      camera.updateMatrixWorld(true)
      const raycaster = new THREE.Raycaster(
        undefined,
        undefined,
        camera.near,
        camera.far
      )
      raycaster.setFromCamera(new THREE.Vector2(), camera)
      const hit = raycaster
        .intersectObjects([roomGroup, furnitureGroup], true)
        .find(({ object }) => object.visible)
      return new BokehPass(scene, camera, {
        focus:
          hit?.distance ?? THREE.MathUtils.clamp(3, camera.near, camera.far),
        aperture: 0.0025,
        maxblur: 0.005,
      })
    },
    ready: Promise.all(loads).then(() => undefined),
    update,
    dispose() {
      disposed = true
      disposeObject(scene)
      for (const resource of clonedResources) resource.dispose()
      floorGrain.dispose()
      fabric.dispose()
      environment?.dispose()
      for (const light of [...lampLights, ...roomLights]) light.dispose()
      sun.dispose()
      hemisphere.dispose()
    },
  }
}

function createEnvironment(renderer: THREE.WebGLRenderer) {
  const room = new RoomEnvironment()
  const generator = new THREE.PMREMGenerator(renderer)
  try {
    return generator.fromScene(room, 0.04)
  } finally {
    generator.dispose()
    room.dispose()
  }
}

export type RenderScene = ReturnType<typeof createRenderScene>

function frameHouse(
  camera: THREE.PerspectiveCamera,
  project: Project,
  direction: THREE.Vector3,
  up: THREE.Vector3
) {
  const bounds = project.room?.bounds ?? project.dimensions
  const height = project.room?.wallHeight ?? project.dimensions.height ?? 2.4
  const center = new THREE.Vector3(0, height / 2, 0)
  const forward = direction.clone().normalize().negate()
  const right = new THREE.Vector3().crossVectors(forward, up).normalize()
  const cameraUp = new THREE.Vector3().crossVectors(right, forward).normalize()
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 0.88
  const tanH = tanV * camera.aspect
  let distance = 1
  for (const x of [-bounds.width / 2, bounds.width / 2]) {
    for (const y of [0, height]) {
      for (const z of [-bounds.depth / 2, bounds.depth / 2]) {
        const relative = new THREE.Vector3(x, y, z).sub(center)
        const depth = relative.dot(forward.clone().negate())
        distance = Math.max(
          distance,
          depth + Math.abs(relative.dot(right)) / tanH,
          depth + Math.abs(relative.dot(cameraUp)) / tanV
        )
      }
    }
  }
  camera.up.copy(up)
  camera.position
    .copy(center)
    .addScaledVector(direction.clone().normalize(), distance)
  camera.near = Math.max(0.05, distance / 100)
  camera.far = distance * 10
  camera.lookAt(center)
  camera.updateProjectionMatrix()
  return camera
}

export function createShotCamera(
  project: Project,
  settings: RenderSettings,
  aspect: number
) {
  if (settings.view === "orbit") {
    return frameHouse(
      new THREE.PerspectiveCamera(40, aspect, 0.1, 200),
      project,
      new THREE.Vector3(0.55, 0.85, 0.75),
      new THREE.Vector3(0, 1, 0)
    )
  }
  if (settings.view === "top") {
    return frameHouse(
      new THREE.PerspectiveCamera(35, aspect, 0.1, 200),
      project,
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0, -1)
    )
  }
  const { pose } = settings
  const camera = new THREE.PerspectiveCamera(pose.fov, aspect, pose.near, 200)
  camera.position.set(pose.x, pose.height, pose.z)
  camera.rotation.order = "YXZ"
  camera.rotation.set(
    THREE.MathUtils.degToRad(pose.pitch),
    -THREE.MathUtils.degToRad(pose.yaw),
    0
  )
  camera.updateProjectionMatrix()
  return camera
}
