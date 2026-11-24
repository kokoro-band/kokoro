import * as THREE from "three"
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js"
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js"
import { OutputPass } from "three/addons/postprocessing/OutputPass.js"
import { RenderPass } from "three/addons/postprocessing/RenderPass.js"

import type { Project } from "@/features/studio/types"
import { LampBloomPass } from "./lamp-bloom-pass"
import {
  applyPreset,
  autoExposure,
  defaultPose,
  defaultRenderSettings,
  planTiles,
  renderDimensions,
  renderKind,
  roomEyePose,
  supersampleFactor,
  timePresets,
  type AspectRatio,
  type RenderSettings,
  type ShotCamera,
  type ShotQuality,
  type ShotSize,
  type Tile,
  type TimeOfDay,
} from "./render-math"
import {
  createRenderScene,
  createShotCamera,
  type RenderScene,
} from "./render-scene"

export type RenderShotOptions = {
  /** Fraction from 0 to 1. */
  onProgress?: (fraction: number) => void
  signal?: AbortSignal
  size?: { width: number; height: number }
  createRenderer?: () => THREE.WebGLRenderer
}

export const webglError =
  "이 브라우저에서 WebGL을 시작하지 못해 렌더링하지 못했어요. 하드웨어 가속을 켜거나 다른 브라우저에서 다시 시도해 주세요."

function abortError() {
  return new DOMException("렌더링을 취소했어요.", "AbortError")
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw abortError()
}

/** Lets the page paint and a cancel click land between heavy GPU steps. */
function yieldToPage(signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    setTimeout(() => (signal?.aborted ? reject(abortError()) : resolve()), 0)
  })
}

function createDefaultRenderer() {
  return new THREE.WebGLRenderer({
    antialias: false,
    preserveDrawingBuffer: true,
    alpha: false,
    powerPreference: "high-performance",
  })
}

function gpuLimit(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext()
  const viewport: Int32Array = gl.getParameter(gl.MAX_VIEWPORT_DIMS)
  return Math.min(
    gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
    gl.getParameter(gl.MAX_TEXTURE_SIZE),
    viewport[0],
    viewport[1],
    4096
  )
}

function canvasToPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(
              new Error(
                "이미지를 만들지 못했어요. 해상도를 낮춰 다시 시도해 주세요."
              )
            ),
      "image/png"
    )
  })
}

function measureExposure(
  renderer: THREE.WebGLRenderer,
  built: RenderScene,
  camera: THREE.PerspectiveCamera
) {
  const width = 96
  const height = Math.max(8, Math.round(width / camera.aspect))
  renderer.setSize(width, height, false)
  renderer.toneMappingExposure = 1
  renderer.render(built.scene, camera)
  const gl = renderer.getContext()
  const pixels = new Uint8Array(width * height * 4)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  return autoExposure(pixels, 1)
}

type Draw = (tile: Tile) => void

async function renderTiles(
  renderer: THREE.WebGLRenderer,
  output: HTMLCanvasElement,
  internal: { width: number; height: number },
  limit: number,
  padding: number,
  draw: Draw,
  progress: (fraction: number) => void,
  signal?: AbortSignal
) {
  const context = output.getContext("2d")
  if (!context) throw new Error("이미지를 만들 캔버스를 열지 못했어요.")
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = "high"
  const scale = output.width / internal.width
  const tiled = Math.max(internal.width, internal.height) > limit
  const overlap = tiled ? Math.min(padding, Math.floor(limit / 8)) : 0
  const tiles = planTiles(internal.width, internal.height, limit - 2 * overlap)
  for (const [index, tile] of tiles.entries()) {
    await yieldToPage(signal)
    // Draw a border around each tile and crop it after AO/bloom sample their neighbors.
    const x = Math.max(0, tile.x - overlap)
    const y = Math.max(0, tile.y - overlap)
    const region = {
      x,
      y,
      width: Math.min(internal.width, tile.x + tile.width + overlap) - x,
      height: Math.min(internal.height, tile.y + tile.height + overlap) - y,
    }
    renderer.setSize(region.width, region.height, false)
    draw(region)
    context.drawImage(
      renderer.domElement,
      tile.x - x,
      tile.y - y,
      tile.width,
      tile.height,
      tile.x * scale,
      tile.y * scale,
      tile.width * scale,
      tile.height * scale
    )
    progress((index + 1) / tiles.length)
  }
}

// Supersample the color edges while evaluating AO at its final pixel density.
class RoomAOPass extends GTAOPass {
  private readonly supersample: number

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    supersample: number
  ) {
    super(
      scene,
      camera,
      Math.ceil(width / supersample),
      Math.ceil(height / supersample)
    )
    this.supersample = supersample
  }

  override setSize(width: number, height: number) {
    super.setSize(
      Math.ceil(width / this.supersample),
      Math.ceil(height / this.supersample)
    )
  }
}

export function createStillPasses(
  built: Pick<RenderScene, "scene" | "createFocusPass" | "hasEmissiveShades">,
  camera: THREE.PerspectiveCamera,
  settings: RenderSettings,
  size: { width: number; height: number },
  supersample = 1
) {
  const effects = []
  if (settings.quality === "고품질") {
    const ao = new RoomAOPass(
      built.scene,
      camera,
      size.width,
      size.height,
      supersample
    )
    ao.updateGtaoMaterial({
      radius: 0.44,
      thickness: 0.24,
      distanceFallOff: 0.7,
      scale: 1.25,
      samples: 12,
      screenSpaceRadius: false,
    })
    ao.blendIntensity = 1
    effects.push(ao)
  }
  const focus = built.createFocusPass(camera)
  if (focus) effects.push(focus)
  if (built.hasEmissiveShades) effects.push(new LampBloomPass())
  effects.push(new OutputPass())
  return [new RenderPass(built.scene, camera), ...effects]
}

function stillDrawer(
  renderer: THREE.WebGLRenderer,
  built: RenderScene,
  camera: THREE.PerspectiveCamera,
  settings: RenderSettings,
  internal: { width: number; height: number },
  limit: number,
  supersample: number
) {
  const size = {
    width: Math.min(internal.width, limit),
    height: Math.min(internal.height, limit),
  }
  const target = new THREE.WebGLRenderTarget(size.width, size.height, {
    type: THREE.HalfFloatType,
    samples:
      supersample === 1 ? Math.min(4, renderer.capabilities.maxSamples) : 0,
  })
  const composer = new EffectComposer(renderer, target)
  composer.setPixelRatio(1)
  for (const pass of createStillPasses(
    built,
    camera,
    settings,
    size,
    supersample
  ))
    composer.addPass(pass)
  return {
    draw: (tile: Tile) => {
      camera.setViewOffset(
        internal.width,
        internal.height,
        tile.x,
        tile.y,
        tile.width,
        tile.height
      )
      composer.setSize(tile.width, tile.height)
      composer.render()
    },
    dispose: () => {
      camera.clearViewOffset()
      for (const pass of composer.passes) pass.dispose()
      composer.dispose()
    },
  }
}

const equirectVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const equirectFragment = /* glsl */ `
uniform samplerCube cube;
uniform vec4 region;
uniform float yaw;
varying vec2 vUv;
#define PI 3.141592653589793
void main() {
  vec2 uv = region.xy + vUv * region.zw;
  float lon = (uv.x - 0.5) * 2.0 * PI + yaw;
  float lat = (uv.y - 0.5) * PI;
  vec3 direction = vec3(sin(lon) * cos(lat), sin(lat), -cos(lon) * cos(lat));
  gl_FragColor = vec4(textureCube(cube, direction).rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

function panoramaDrawer(
  renderer: THREE.WebGLRenderer,
  built: RenderScene,
  settings: RenderSettings,
  size: { width: number; height: number },
  limit: number
) {
  const faceSize = Math.min(
    limit,
    2048,
    THREE.MathUtils.ceilPowerOfTwo(size.width / 4)
  )
  const cubeTarget = new THREE.WebGLCubeRenderTarget(faceSize, {
    type: THREE.HalfFloatType,
    generateMipmaps: false,
  })
  const { pose } = settings
  const cubeCamera = new THREE.CubeCamera(pose.near, 200, cubeTarget)
  cubeCamera.position.set(pose.x, pose.height, pose.z)
  built.scene.add(cubeCamera)
  try {
    cubeCamera.update(renderer, built.scene)
  } catch (error) {
    built.scene.remove(cubeCamera)
    cubeTarget.dispose()
    throw error
  }

  const material = new THREE.ShaderMaterial({
    uniforms: {
      cube: { value: cubeTarget.texture },
      region: { value: new THREE.Vector4(0, 0, 1, 1) },
      yaw: { value: THREE.MathUtils.degToRad(pose.yaw) },
    },
    vertexShader: equirectVertex,
    fragmentShader: equirectFragment,
    depthTest: false,
    depthWrite: false,
    toneMapped: true,
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  const quadScene = new THREE.Scene()
  quadScene.add(quad)
  const quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  return {
    draw: (tile: Tile) => {
      material.uniforms.region.value.set(
        tile.x / size.width,
        1 - (tile.y + tile.height) / size.height,
        tile.width / size.width,
        tile.height / size.height
      )
      renderer.setRenderTarget(null)
      renderer.render(quadScene, quadCamera)
    },
    dispose: () => {
      built.scene.remove(cubeCamera)
      cubeTarget.dispose()
      quad.geometry.dispose()
      material.dispose()
    },
  }
}

export type ShotRequest = Omit<RenderShotOptions, "size"> & {
  camera: ShotCamera
  size: ShotSize
  aspect: AspectRatio
  quality: ShotQuality
  timeOfDay: TimeOfDay
}

function settingsForShot(project: Project, request: ShotRequest) {
  const { camera } = request
  const view =
    camera.kind === "current" || camera.kind === "room"
      ? "firstPerson"
      : camera.kind
  const settings = applyPreset(
    defaultRenderSettings(),
    timePresets[request.timeOfDay]
  )
  return {
    ...settings,
    view,
    currentCamera: camera.kind === "current",
    pose:
      camera.kind === "current"
        ? camera.pose
        : "roomIndex" in camera && project.room
          ? roomEyePose(project.room, camera.roomIndex)
          : defaultPose(project.room),
    resolution: request.size,
    aspect: request.aspect,
    quality: request.quality,
  } satisfies RenderSettings
}

async function waitForModels(ready: Promise<void>, signal?: AbortSignal) {
  if (!signal) return ready
  throwIfAborted(signal)
  let cancel = () => {}
  try {
    await Promise.race([
      ready,
      new Promise<never>((_, reject) => {
        cancel = () => reject(abortError())
        signal.addEventListener("abort", cancel, { once: true })
      }),
    ])
  } finally {
    signal.removeEventListener("abort", cancel)
  }
}

export async function renderShot(
  project: Project,
  request: RenderSettings | ShotRequest,
  options: RenderShotOptions = {}
) {
  const settings =
    "camera" in request ? settingsForShot(project, request) : request
  const { signal, onProgress, createRenderer } =
    "camera" in request ? request : options
  throwIfAborted(signal)
  const kind = renderKind(settings.view)
  const size =
    options.size ?? renderDimensions(settings.resolution, settings.aspect, kind)

  let renderer: THREE.WebGLRenderer
  try {
    renderer = (createRenderer ?? createDefaultRenderer)()
    if (!renderer.getContext()) {
      renderer.dispose()
      throw new Error("WebGL context missing")
    }
  } catch (error) {
    throw new Error(webglError, { cause: error })
  }

  let built: RenderScene | undefined
  let drawer: { draw: Draw; dispose: () => void } | null = null
  try {
    renderer.setPixelRatio(1)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.AgXToneMapping
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = true
    const limit = gpuLimit(renderer)
    built = createRenderScene(project, settings, { renderer })
    onProgress?.(0.02)
    await waitForModels(built.ready, signal)
    throwIfAborted(signal)
    onProgress?.(0.1)
    renderer.shadowMap.needsUpdate = true

    const camera = createShotCamera(
      project,
      settings,
      kind === "panorama" ? 16 / 9 : size.width / size.height
    )
    const exposure = settings.autoTone
      ? measureExposure(renderer, built, camera)
      : 1
    renderer.toneMappingExposure = exposure
    await yieldToPage(signal)
    onProgress?.(0.15)

    const supersample = supersampleFactor(size, limit, kind)
    const internal = {
      width: size.width * supersample,
      height: size.height * supersample,
    }
    drawer =
      kind === "panorama"
        ? panoramaDrawer(renderer, built, settings, size, limit)
        : stillDrawer(
            renderer,
            built,
            camera,
            settings,
            internal,
            limit,
            supersample
          )

    const output = document.createElement("canvas")
    output.width = size.width
    output.height = size.height
    const activeDrawer = drawer
    await renderTiles(
      renderer,
      output,
      internal,
      limit,
      kind === "still" ? 96 : 0,
      (tile) => activeDrawer.draw(tile),
      (fraction) => onProgress?.(0.15 + fraction * 0.8),
      signal
    )
    throwIfAborted(signal)
    const blob = await canvasToPng(output)
    throwIfAborted(signal)
    onProgress?.(1)
    return blob
  } finally {
    drawer?.dispose()
    built?.dispose()
    renderer.renderLists.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
