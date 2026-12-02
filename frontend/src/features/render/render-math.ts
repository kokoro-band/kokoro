import { roomCenter } from "@/features/studio/house-navigation"
import type { Point2, RoomModel } from "@/features/studio/types"

export const aspectRatios = ["16:9", "9:16", "4:3", "3:4", "1:1"] as const
export type AspectRatio = (typeof aspectRatios)[number]

export const resolutions = {
  HD: { label: "HD", still: 1280, panorama: 1280, panoramaLabel: "HD" },
  FHD: { label: "FHD", still: 1920, panorama: 1920, panoramaLabel: "FHD" },
  QHD: { label: "QHD", still: 2560, panorama: 2560, panoramaLabel: "QHD" },
  standard: {
    label: "기본",
    still: 960,
    panorama: 2048,
    panoramaLabel: "기본",
  },
  "2k": { label: "2K", still: 1920, panorama: 4096, panoramaLabel: "4K" },
  "4k": { label: "4K", still: 3840, panorama: 6144, panoramaLabel: "6K" },
} as const
export type Resolution = keyof typeof resolutions
export const resolutionKeys = [
  "HD",
  "FHD",
  "QHD",
  "standard",
  "2k",
  "4k",
] as const satisfies readonly Resolution[]

export const studioResolutions = [
  "standard",
  "2k",
  "4k",
] as const satisfies readonly Resolution[]

export type ShotSize = "HD" | "FHD" | "QHD"
export type ShotQuality = "빠르게" | "고품질"
export type TimeOfDay = "아침" | "낮" | "저녁" | "밤"

export type RenderKind = "still" | "panorama"

export const viewKinds = ["firstPerson", "orbit", "top", "panorama"] as const
export type ViewKind = (typeof viewKinds)[number]
export const viewLabels: Record<ViewKind, string> = {
  firstPerson: "일인칭 뷰어",
  orbit: "조감도",
  top: "평면 위에서",
  panorama: "파노라마",
}

/**
 * A first-person camera in scene metres. x/z are centred on the house like the
 * editor scene. yaw is clockwise from plan north (-z), so 90 looks toward +x.
 */
export type CameraPose = {
  x: number
  z: number
  height: number
  yaw: number
  pitch: number
  fov: number
  near: number
}

export const lightingPresets = [
  "manual",
  "sunrise",
  "morning",
  "day",
  "evening",
  "night",
] as const
export type LightingPreset = (typeof lightingPresets)[number]
export const presetLabels: Record<LightingPreset, string> = {
  manual: "수동",
  sunrise: "일출·일몰",
  morning: "아침",
  day: "낮",
  evening: "저녁",
  night: "밤",
}

const presetValues: Record<
  Exclude<LightingPreset, "manual">,
  {
    month: number
    hour: number
    temperature: number
    sunIntensity: number
    environmentIntensity: number
  }
> = {
  sunrise: {
    month: 6,
    hour: 6.5,
    temperature: 3200,
    sunIntensity: 0.9,
    environmentIntensity: 0.8,
  },
  morning: {
    month: 9,
    hour: 9,
    temperature: 5200,
    sunIntensity: 1,
    environmentIntensity: 1,
  },
  day: {
    month: 6,
    hour: 13,
    temperature: 6500,
    sunIntensity: 1.1,
    environmentIntensity: 1.1,
  },
  evening: {
    month: 9,
    hour: 17,
    temperature: 3300,
    sunIntensity: 1,
    environmentIntensity: 0.8,
  },
  night: {
    month: 12,
    hour: 21,
    temperature: 2700,
    sunIntensity: 0,
    environmentIntensity: 0.35,
  },
}

export type RenderSettings = {
  view: ViewKind
  aspect: AspectRatio
  resolution: Resolution
  quality?: ShotQuality
  currentCamera?: boolean
  autoTone: boolean
  autoFocus: boolean
  furnitureLighting: boolean
  preset: LightingPreset
  sun: { month: number; hour: number; intensity: number }
  environment: { temperature: number; intensity: number; rotation: number }
  pose: CameraPose
}

export type ShotCamera =
  | { kind: "current"; pose: CameraPose }
  | { kind: "top" | "orbit" }
  | { kind: "room" | "panorama"; roomIndex: number }

export const timePresets = {
  아침: "morning",
  낮: "day",
  저녁: "evening",
  밤: "night",
} as const satisfies Record<TimeOfDay, LightingPreset>

export const eyeHeight = 1.6
export const maxCameraHeight = 2.8
export const fovRange = { min: 30, max: 100, default: 60 }
export const nearRange = { min: 0.05, max: 5 }

export function defaultRenderSettings(): RenderSettings {
  return {
    view: "firstPerson",
    aspect: "16:9",
    resolution: "standard",
    autoTone: false,
    autoFocus: false,
    furnitureLighting: false,
    preset: "manual",
    sun: { month: 9, hour: 13, intensity: 1 },
    environment: { temperature: 6500, intensity: 1, rotation: 0 },
    pose: {
      x: 0,
      z: 0,
      height: eyeHeight,
      yaw: 0,
      pitch: 0,
      fov: fovRange.default,
      near: 0.1,
    },
  }
}

export function applyPreset(
  settings: RenderSettings,
  preset: LightingPreset
): RenderSettings {
  if (preset === "manual") return { ...settings, preset }
  const values = presetValues[preset]
  return {
    ...settings,
    preset,
    furnitureLighting: preset === "night" || settings.furnitureLighting,
    sun: {
      month: values.month,
      hour: values.hour,
      intensity: values.sunIntensity,
    },
    environment: {
      ...settings.environment,
      temperature: values.temperature,
      intensity: values.environmentIntensity,
    },
  }
}

export function renderKind(view: ViewKind): RenderKind {
  return view === "panorama" ? "panorama" : "still"
}

export function renderDimensions(
  resolution: Resolution,
  aspect: AspectRatio,
  kind: RenderKind = "still"
) {
  const size = resolutions[resolution]
  if (kind === "panorama")
    return { width: size.panorama, height: size.panorama / 2 }
  const [a, b] = aspect.split(":").map(Number)
  const long = size.still
  return a >= b
    ? { width: long, height: Math.round((long * b) / a) }
    : { width: Math.round((long * a) / b), height: long }
}

export function resolutionLabel(resolution: Resolution, kind: RenderKind) {
  return kind === "panorama"
    ? resolutions[resolution].panoramaLabel
    : resolutions[resolution].label
}

/** Keep supersampled stills in a single tile so screen-space effects use the full frame. */
export function supersampleFactor(
  size: { width: number; height: number },
  limit: number,
  kind: RenderKind
) {
  return kind === "still" && 2 * Math.max(size.width, size.height) <= limit
    ? 2
    : 1
}

export type Tile = { x: number; y: number; width: number; height: number }

export function planTiles(width: number, height: number, maxSize: number) {
  const columns = Math.ceil(width / maxSize)
  const rows = Math.ceil(height / maxSize)
  const tileWidth = Math.ceil(width / columns)
  const tileHeight = Math.ceil(height / rows)
  const tiles: Tile[] = []
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const x = column * tileWidth
      const y = row * tileHeight
      tiles.push({
        x,
        y,
        width: Math.min(tileWidth, width - x),
        height: Math.min(tileHeight, height - y),
      })
    }
  }
  return tiles
}

const degrees = Math.PI / 180
export const seoulLatitude = 37.5

/**
 * Approximate solar position using local solar time. Azimuth is clockwise from
 * north, so 90 is east and 180 is south.
 */
export function solarPosition(
  month: number,
  hour: number,
  latitude = seoulLatitude
) {
  const day = Math.round(30.44 * (month - 1) + 15)
  const declination = 23.44 * Math.sin((2 * Math.PI * (284 + day)) / 365)
  const hourAngle = 15 * (hour - 12)
  const lat = latitude * degrees
  const dec = declination * degrees
  const ha = hourAngle * degrees
  const sinElevation =
    Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinElevation))) / degrees
  const fromSouth =
    Math.atan2(
      Math.sin(ha),
      Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)
    ) / degrees
  const azimuth = (fromSouth + 180 + 360) % 360
  return { elevation, azimuth }
}

/** Unit vector from the scene toward the sun. Plan north is -z and east is +x. */
export function sunDirection(month: number, hour: number, rotation: number) {
  const { elevation, azimuth } = solarPosition(month, hour)
  const az = (azimuth + rotation) * degrees
  const el = elevation * degrees
  return [
    Math.sin(az) * Math.cos(el),
    Math.sin(el),
    -Math.cos(az) * Math.cos(el),
  ] as [number, number, number]
}

export function sunTemperature(elevation: number) {
  const t = Math.max(0, Math.min(1, elevation / 40))
  return 2200 + (5600 - 2200) * t
}

const clamp01 = (value: number) => Math.max(0, Math.min(1, value))

/** Black-body colour temperature to linear-ish RGB in 0..1 (Tanner Helland fit). */
export function kelvinToRgb(kelvin: number) {
  const t = Math.max(1000, Math.min(40000, kelvin)) / 100
  const red = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592)
  const green =
    t <= 66
      ? 99.4708025861 * Math.log(t) - 161.1195681661
      : 288.1221695283 * Math.pow(t - 60, -0.0755148492)
  const blue =
    t >= 66
      ? 255
      : t <= 19
        ? 0
        : 138.5177312231 * Math.log(t - 10) - 305.0447927307
  return [clamp01(red / 255), clamp01(green / 255), clamp01(blue / 255)] as [
    number,
    number,
    number,
  ]
}

export function autoExposure(pixels: ArrayLike<number>, current: number) {
  const histogram = new Uint32Array(256)
  const count = Math.floor(pixels.length / 4)
  if (!count) return current
  for (let index = 0; index < count * 4; index += 4) {
    const luminance = Math.round(
      0.2126 * pixels[index] +
        0.7152 * pixels[index + 1] +
        0.0722 * pixels[index + 2]
    )
    histogram[luminance]++
  }
  let cumulative = 0
  let median = 0
  for (; median < histogram.length - 1; median++) {
    cumulative += histogram[median]
    if (cumulative >= count * 0.5) break
  }
  const ratio = Math.max(0.5, Math.min(2.5, 118 / Math.max(median, 1)))
  return Math.max(0.3, Math.min(4, current * ratio))
}

export type MoveAction =
  | "forward"
  | "back"
  | "left"
  | "right"
  | "turnLeft"
  | "turnRight"
  | "up"
  | "down"

const keyActions: Record<string, MoveAction> = {
  KeyW: "forward",
  KeyS: "back",
  KeyA: "left",
  KeyD: "right",
  KeyQ: "turnLeft",
  KeyE: "turnRight",
  KeyR: "up",
  KeyF: "down",
}

export function keyAction(code: string) {
  return keyActions[code] ?? null
}

export const moveStep = { distance: 0.2, turn: 5, height: 0.05 }

const round = (value: number, digits = 3) =>
  Math.round(value * 10 ** digits) / 10 ** digits
export const normalizeYaw = (yaw: number) => round(((yaw % 360) + 360) % 360, 2)

export function poseForward(yaw: number) {
  return [Math.sin(yaw * degrees), -Math.cos(yaw * degrees)] as Point2
}

export function clampToHouse(
  model: RoomModel | undefined,
  x: number,
  z: number
) {
  if (!model) return [x, z] as Point2
  const halfWidth = model.bounds.width / 2
  const halfDepth = model.bounds.depth / 2
  return [
    Math.max(-halfWidth, Math.min(halfWidth, x)),
    Math.max(-halfDepth, Math.min(halfDepth, z)),
  ] as Point2
}

export function movePose(
  pose: CameraPose,
  action: MoveAction,
  model?: RoomModel
): CameraPose {
  const [fx, fz] = poseForward(pose.yaw)
  const step = moveStep.distance
  const shift = (dx: number, dz: number) => {
    const [x, z] = clampToHouse(model, pose.x + dx, pose.z + dz)
    return { ...pose, x: round(x), z: round(z) }
  }
  switch (action) {
    case "forward":
      return shift(fx * step, fz * step)
    case "back":
      return shift(-fx * step, -fz * step)
    // Right of the view direction on the plan is (-fz, fx).
    case "right":
      return shift(-fz * step, fx * step)
    case "left":
      return shift(fz * step, -fx * step)
    case "turnLeft":
      return { ...pose, yaw: normalizeYaw(pose.yaw - moveStep.turn) }
    case "turnRight":
      return { ...pose, yaw: normalizeYaw(pose.yaw + moveStep.turn) }
    case "up":
      return {
        ...pose,
        height: round(Math.min(maxCameraHeight, pose.height + moveStep.height)),
      }
    case "down":
      return {
        ...pose,
        height: round(Math.max(0, pose.height - moveStep.height)),
      }
  }
}

export function yawToward(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number
) {
  return normalizeYaw(Math.atan2(toX - fromX, -(toZ - fromZ)) / degrees)
}

function distanceToSegment(
  [px, pz]: Point2,
  [ax, az]: Point2,
  [bx, bz]: Point2
) {
  const dx = bx - ax
  const dz = bz - az
  const lengthSquared = dx * dx + dz * dz
  const t = lengthSquared
    ? Math.max(
        0,
        Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSquared)
      )
    : 0
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

function polygonDistance(point: Point2, polygon: Point2[]) {
  return Math.min(
    ...polygon.map((start, index) =>
      distanceToSegment(point, start, polygon[(index + 1) % polygon.length])
    )
  )
}

const basePose = () => defaultRenderSettings().pose

export function roomEyePose(model: RoomModel, roomIndex: number): CameraPose {
  const room = model.rooms[roomIndex]
  const offsetX = model.bounds.width / 2
  const offsetZ = model.bounds.depth / 2
  if (!room) return { ...basePose(), ...overviewEye(model) }
  const [cx, cz] = roomCenter(room)

  let best: { point: Point2; inward: Point2; distance: number } | null = null
  for (const opening of model.openings) {
    if (opening.type !== "door") continue
    const wall = model.walls.find((item) => item.id === opening.wallId)
    if (!wall) continue
    const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1])
    if (!length) continue
    const ux = (wall.b[0] - wall.a[0]) / length
    const uz = (wall.b[1] - wall.a[1]) / length
    const mid = (opening.from + opening.to) / 2
    const point: Point2 = [wall.a[0] + ux * mid, wall.a[1] + uz * mid]
    const distance = polygonDistance(point, room.polygon)
    if (distance > 0.35) continue
    let normal: Point2 = [-uz, ux]
    if ((cx - point[0]) * normal[0] + (cz - point[1]) * normal[1] < 0)
      normal = [uz, -ux]
    if (!best || distance < best.distance)
      best = { point, inward: normal, distance }
  }

  let eye: Point2
  if (best) {
    eye = [
      best.point[0] + best.inward[0] * 0.45,
      best.point[1] + best.inward[1] * 0.45,
    ]
  } else {
    const far = room.polygon.reduce((found, point) =>
      Math.hypot(point[0] - cx, point[1] - cz) >
      Math.hypot(found[0] - cx, found[1] - cz)
        ? point
        : found
    )
    eye = [cx + (far[0] - cx) * 0.7, cz + (far[1] - cz) * 0.7]
  }
  return {
    ...basePose(),
    x: round(eye[0] - offsetX),
    z: round(eye[1] - offsetZ),
    height: eyeHeight,
    yaw: yawToward(eye[0], eye[1], cx, cz),
  }
}

function overviewEye(model: RoomModel) {
  const [x, z] = model.spawn ?? [model.bounds.width / 2, model.bounds.depth / 2]
  return {
    x: round(x - model.bounds.width / 2),
    z: round(z - model.bounds.depth / 2),
    height: eyeHeight,
  }
}

export function defaultPose(model: RoomModel | undefined): CameraPose {
  if (!model) return basePose()
  if (model.rooms.length) return roomEyePose(model, 0)
  return { ...basePose(), ...overviewEye(model) }
}

export function poseFromEditorCamera(
  model: RoomModel | undefined,
  camera: {
    position: [number, number, number]
    target: [number, number, number]
  }
): CameraPose {
  const [px, , pz] = camera.position
  const [tx, , tz] = camera.target
  const horizontal = Math.hypot(tx - px, tz - pz)
  const yaw = horizontal > 0.01 ? yawToward(px, pz, tx, tz) : 0
  const [fx, fz] = poseForward(yaw)
  const [x, z] = clampToHouse(model, tx - fx * 1.5, tz - fz * 1.5)
  return { ...basePose(), x: round(x), z: round(z), yaw, height: eyeHeight }
}
