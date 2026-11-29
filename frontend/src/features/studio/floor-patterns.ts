import * as THREE from "three"
import { finishId } from "./room-finishes"
import type { RoomModel, ViewMode } from "./types"

// Width and depth of one seamless Blender image, in meters.
const patternSize: Record<string, [number, number]> = {
  oak: [2.4, 1.2],
  walnut: [2.4, 1.2],
  stone: [1.2, 1.2],
  "door-oak": [0.9, 2.1],
}

export function floorTextureUrl(id: string) {
  return `${import.meta.env.BASE_URL}models/finishes/${id}-floor.webp`
}

export function loadRoomMaps(
  room: Pick<RoomModel, "rooms" | "openings"> | undefined,
  mode: ViewMode,
  maxAnisotropy: number,
  manager?: THREE.LoadingManager
) {
  const ids = new Set([
    "oak",
    ...(room?.rooms ?? []).map((label) => finishId(label, "floorFinish")),
  ])
  if (
    mode !== "2d" &&
    room?.openings.some((opening) => opening.type === "door")
  )
    ids.add("door-oak")
  const maps = new Map<string, THREE.Texture>()
  const loader = new THREE.TextureLoader(manager)
  const white = document.createElement("canvas")
  white.width = white.height = 1
  const context = white.getContext("2d")
  if (!context) return maps
  context.fillStyle = "white"
  context.fillRect(0, 0, 1, 1)
  for (const id of ids) {
    const size = patternSize[id]
    if (!size) continue
    // A white texel preserves the catalog color while loading or if the file is unavailable.
    const texture: THREE.Texture<HTMLImageElement | HTMLCanvasElement> =
      loader.load(
        id === "door-oak"
          ? `${import.meta.env.BASE_URL}models/finishes/oak-door.webp`
          : floorTextureUrl(id),
        (loaded) => {
          // WebGL cannot resize the 1x1 allocation in place. Upload the decoded image to new storage.
          loaded.dispose()
          loaded.needsUpdate = true
        }
      )
    texture.image = white
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.repeat.set(1 / size[0], 1 / size[1])
    texture.anisotropy = Math.min(4, maxAnisotropy)
    texture.needsUpdate = true
    maps.set(id, texture)
  }
  return maps
}
