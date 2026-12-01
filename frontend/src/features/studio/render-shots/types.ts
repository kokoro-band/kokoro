export const cameraNames = {
  editor: "3D 편집기 시점",
  top: "집 전체 위에서",
  plan: "2D 배치도",
  iso: "조감도",
  eye: "방 눈높이",
  panorama: "360° 파노라마",
} as const
export type CameraMode = keyof typeof cameraNames
export type ReadCamera = () => {
  position: [number, number, number]
  quaternion: [number, number, number, number]
  fov: number
  interior?: boolean
  doorAngles: Map<string, number>
}
export type ShotLighting = {
  azimuth: number
  elevation: number
  sunlight: number
  ambient: number
  colorTemperature?: number
}

export type ShotSettings = {
  camera: CameraMode
  resolution: number
  ratio: string
  room: number
  planRoom?: number
  quality: "standard" | "high"
  time: "day" | "morning" | "sunset"
  lighting?: ShotLighting
}
export function imageDimensions(settings: ShotSettings) {
  if (settings.camera === "panorama")
    return [settings.resolution, settings.resolution / 2] as const
  const [x, y] = settings.ratio.split(":").map(Number)
  const scale = settings.resolution / Math.max(x, y)
  return [Math.round(x * scale), Math.round(y * scale)] as const
}
export type Shot = {
  id: string
  projectId: string
  projectName: string
  name: string
  createdAt: number
  width: number
  height: number
  panorama: boolean
  thumbnail: Blob
}

// Gallery images have generated UUIDs. Keep file extensions on devices using an ASCII filesystem locale.
export function shotFilename(id: string) {
  return "kokoro-render-" + id + ".png"
}
