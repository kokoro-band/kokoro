import * as THREE from "three"
import { loadRoomMaps } from "../floor-patterns"
import { containsPoint, roomCenter } from "../house-navigation"
import { upgradeFurnitureModel } from "../furniture-models"
import {
  buildRoomGroup,
  buildDimensionRoom,
  updateFocusedRoomWalls,
  updatePlanLabels,
} from "../room-geometry"
import { makeFurnitureModel, disposeGroup } from "../scene-models"
import { upgradePlanFurniture } from "../plan-furniture-image"
import { planShotCamera, planShotProject } from "./plan"
import { overviewDistance } from "../overview-camera"
import type { Project, RoomLabel, Point2 } from "../types"
import { imageDimensions, type ShotSettings, type ReadCamera } from "./types"

const palettes = {
  day: {
    sky: "#ecf0f1",
    sun: "#fff4de",
    ground: "#c8c4b9",
    position: [-4, 9, -4],
  },
  morning: {
    sky: "#e2eef7",
    sun: "#ffe1aa",
    ground: "#c0beb1",
    position: [-7, 5, 2],
  },
  sunset: {
    sky: "#efcbb8",
    sun: "#ffb274",
    ground: "#bba6a6",
    position: [7, 3, -3],
  },
}

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("PNG 이미지를 만들지 못했어요.")),
      "image/png"
    )
  )
}
async function whileActive<T>(
  work: Promise<T>,
  signal: AbortSignal
): Promise<T> {
  signal.throwIfAborted()
  let cancel!: () => void
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
  })
  signal.addEventListener("abort", cancel, { once: true })
  try {
    return await Promise.race([work, cancelled])
  } finally {
    signal.removeEventListener("abort", cancel)
  }
}

function frame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

function eyePosition(project: Project, index: number) {
  const bounds = project.room?.bounds ?? project.dimensions
  const polygon: Point2[] = project.room?.rooms[index]?.polygon ??
    project.room?.outline ?? [
      [0, 0],
      [bounds.width, 0],
      [bounds.width, bounds.depth],
      [0, bounds.depth],
    ]
  const center = roomCenter({ name: "", polygon })
  // Look into the room from a point inside its perimeter.
  let eye = center
  for (const vertex of polygon) {
    const point: Point2 = [
      vertex[0] * 0.68 + center[0] * 0.32,
      vertex[1] * 0.68 + center[1] * 0.32,
    ]
    if (
      containsPoint(polygon, ...point) &&
      !project.furniture.some(
        (item) => Math.hypot(item.x - point[0], item.z - point[1]) < 0.65
      )
    ) {
      eye = point
      break
    }
  }
  const height = Math.min(
    1.55,
    (project.room?.wallHeight ?? project.dimensions.height) * 0.68
  )
  return {
    eye: new THREE.Vector3(
      eye[0] - bounds.width / 2,
      height,
      eye[1] - bounds.depth / 2
    ),
    target: new THREE.Vector3(
      center[0] - bounds.width / 2,
      height - 0.12,
      center[1] - bounds.depth / 2 + (eye === center ? -0.5 : 0)
    ),
  }
}

function snapshotCamera(
  project: Project,
  settings: ShotSettings,
  aspect: number,
  view: ReturnType<ReadCamera> | undefined
) {
  const bounds = project.room?.bounds ?? project.dimensions,
    height = project.room?.wallHeight ?? project.dimensions.height
  const extent = Math.hypot(bounds.width, bounds.depth, height)
  if (settings.camera === "plan") return planShotCamera(project, aspect)
  if (settings.camera === "top") {
    const frameHeight = Math.max(bounds.depth, bounds.width / aspect) * 1.12
    const camera = new THREE.OrthographicCamera(
      (-frameHeight * aspect) / 2,
      (frameHeight * aspect) / 2,
      frameHeight / 2,
      -frameHeight / 2,
      0.01,
      extent * 6
    )
    camera.up.set(0, 0, -1)
    camera.position.set(0, extent * 2, 0)
    camera.lookAt(0, 0, 0)
    return camera
  }
  const camera = new THREE.PerspectiveCamera(
    48,
    aspect,
    0.02,
    Math.max(150, extent * 8, (extent / aspect) * 8)
  )
  if (settings.camera === "editor") {
    if (!view)
      throw new Error(
        "3D 편집기 시점을 준비하지 못했어요. 3D 화면을 연 뒤 다시 촬영해 주세요."
      )
    camera.position.fromArray(view.position)
    camera.quaternion.fromArray(view.quaternion)
    camera.fov = view.fov
    camera.updateProjectionMatrix()
  } else if (settings.camera === "eye" || settings.camera === "panorama") {
    const pose = eyePosition(project, settings.room)
    camera.position.copy(pose.eye)
    camera.lookAt(pose.target)
  } else {
    const target = new THREE.Vector3(0, height * 0.34, 0)
    const direction = new THREE.Vector3(1, 1.3, 1.5).normalize()
    camera.position.copy(target).addScaledVector(direction, extent)
    camera.lookAt(target)
    const outline: Point2[] = project.room?.outline ?? [
      [0, 0],
      [bounds.width, 0],
      [bounds.width, bounds.depth],
      [0, bounds.depth],
    ]
    camera.position
      .copy(target)
      .addScaledVector(
        direction,
        overviewDistance(camera, target, outline, bounds, height)
      )
  }
  return camera
}

function renderPanorama(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  viewpoint: THREE.Camera,
  width: number
) {
  const cube = new THREE.WebGLCubeRenderTarget(
    Math.max(1, Math.ceil(width / 4)),
    {
      type: renderer.extensions.has("EXT_color_buffer_float")
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType,
    }
  )
  const camera = new THREE.CubeCamera(0.025, 5000, cube)
  const material = new THREE.ShaderMaterial({
    uniforms: { environment: { value: cube.texture } },
    vertexShader:
      "varying vec2 texUv;void main(){texUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader: `uniform samplerCube environment;
varying vec2 texUv;
void main(){
  float yaw=(texUv.x-.5)*6.28318530718;
  float pitch=(texUv.y-.5)*3.14159265359;
  vec3 direction=vec3(cos(yaw)*cos(pitch),sin(pitch),sin(yaw)*cos(pitch));
  gl_FragColor=textureCube(environment,direction);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
    depthTest: false,
    depthWrite: false,
  })
  const geometry = new THREE.PlaneGeometry(2, 2)
  try {
    camera.position.copy(viewpoint.position)
    const direction = viewpoint.getWorldDirection(new THREE.Vector3())
    camera.rotation.y = Math.atan2(-direction.x, -direction.z)
    camera.update(renderer, scene)
    const flat = new THREE.Scene()
    flat.add(new THREE.Mesh(geometry, material))
    renderer.render(flat, new THREE.Camera())
  } finally {
    cube.dispose()
    geometry.dispose()
    material.dispose()
  }
}

export async function captureShot(
  source: Project,
  settings: ShotSettings,
  view: ReturnType<ReadCamera> | undefined,
  focusRoom: RoomLabel | null,
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  const plan = settings.camera === "plan"
  const project = plan ? planShotProject(source, settings.planRoom) : source
  const [width, height] = imageDimensions(settings)
  signal.throwIfAborted()
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: settings.quality === "high",
      preserveDrawingBuffer: true,
    })
  } catch {
    throw new Error(
      "WebGL을 시작할 수 없어요. 브라우저의 그래픽 가속을 확인하고 다시 촬영해 주세요."
    )
  }
  const stage = new THREE.Group()
  let floorMaps = new Map<string, THREE.Texture>()
  let light: THREE.DirectionalLight | undefined
  let disposed = false
  try {
    if (Math.max(width, height) > renderer.capabilities.maxTextureSize)
      throw new Error(
        "이 기기에서 지원하는 크기를 넘었어요. 해상도를 낮춰 주세요."
      )
    renderer.setSize(width, height, false)
    const gl = renderer.getContext()
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height)
      throw new Error(
        "기기에서 이 이미지 크기를 만들 수 없어요. 해상도를 낮춰 주세요."
      )
    renderer.toneMapping = plan
      ? THREE.NoToneMapping
      : THREE.ACESFilmicToneMapping
    renderer.shadowMap.enabled = !plan
    renderer.shadowMap.type = THREE.PCFShadowMap
    const palette = palettes[settings.time]
    const bounds = project.room?.bounds ?? project.dimensions
    const extent = Math.max(bounds.width, bounds.depth)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(plan ? "#F7F8F8" : palette.sky)
    scene.add(stage, new THREE.HemisphereLight("#fffaf0", palette.ground, 1.9))
    light = new THREE.DirectionalLight(palette.sun, 2.2)
    light.position
      .fromArray(palette.position)
      .multiplyScalar(Math.max(extent / 7, 1))
    light.castShadow = true
    light.shadow.mapSize.setScalar(
      width <= 480 ? 512 : settings.quality === "high" ? 2048 : 1024
    )
    Object.assign(light.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
      far: extent * 6 + 30,
    })
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.normalBias = 0.015
    scene.add(light)
    const interior =
      settings.camera === "eye" ||
      settings.camera === "panorama" ||
      (settings.camera === "editor" && view?.interior)
    const mode = plan ? "2d" : interior ? "vr" : "3d"
    progress(10)
    await whileActive(frame(), signal)
    signal.throwIfAborted()
    if (project.room) {
      const room = project.room
      const ready = new Promise<void>((resolve) => {
        const manager = new THREE.LoadingManager(resolve)
        floorMaps = loadRoomMaps(
          room,
          mode,
          renderer.capabilities.getMaxAnisotropy(),
          manager
        )
        if (floorMaps.size === 0) resolve()
      })
      await whileActive(ready, signal)
      signal.throwIfAborted()
      const shell = buildRoomGroup(project.room, mode, view?.doorAngles, {
        overview: !plan && (settings.camera !== "editor" || !focusRoom),
        exteriorOutline: source.room?.outline,
        focusRoom: settings.camera === "editor" ? focusRoom : undefined,
        floorMaps,
      })
      if (settings.camera === "editor" && view)
        updateFocusedRoomWalls(
          shell,
          new THREE.Vector3().fromArray(view.position)
        )
      if (plan) updatePlanLabels(shell, project.room, project.furniture)
      else
        shell.traverse((node) => {
          if (node instanceof THREE.Sprite) node.visible = false
        })
      stage.add(shell)
    } else stage.add(buildDimensionRoom(mode, project.dimensions))
    let loaded = 0
    await whileActive(
      Promise.all(
        project.furniture.map(async (item) => {
          const { group, catalogItem } = makeFurnitureModel(
            item,
            bounds,
            plan ? "2d" : "3d"
          )
          stage.add(group)
          if (catalogItem && (plan || catalogItem.modelUrl)) {
            const upgrade = plan ? upgradePlanFurniture : upgradeFurnitureModel
            await upgrade(
              group,
              catalogItem,
              () => !disposed && !signal.aborted,
              disposeGroup,
              () => {}
            )
          }
          if (!signal.aborted)
            progress(
              20 + Math.round(50 * (++loaded / project.furniture.length))
            )
        })
      ),
      signal
    )
    signal.throwIfAborted()
    const camera = snapshotCamera(project, settings, width / height, view)
    progress(75)
    await whileActive(frame(), signal)
    signal.throwIfAborted()
    if (settings.camera === "panorama")
      renderPanorama(renderer, scene, camera, width)
    else renderer.render(scene, camera)
    if (renderer.getContext().isContextLost())
      throw new Error(
        "WebGL 연결이 끊겼어요. 해상도를 낮춰 다시 촬영해 주세요."
      )
    const thumb = document.createElement("canvas")
    thumb.width = Math.min(320, width)
    thumb.height = Math.max(1, Math.round((height * thumb.width) / width))
    const ctx = thumb.getContext("2d")
    if (!ctx) throw new Error("이미지를 만들지 못했어요.")
    ctx.drawImage(renderer.domElement, 0, 0, thumb.width, thumb.height)
    progress(90)
    const [image, thumbnail] = await whileActive(
      Promise.all([png(renderer.domElement), png(thumb)]),
      signal
    )
    signal.throwIfAborted()
    return { image, thumbnail, width, height }
  } finally {
    disposed = true
    disposeGroup(stage)
    for (const texture of floorMaps.values()) texture.dispose()
    light?.shadow.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
