import {
  Box2,
  Group,
  Matrix4,
  PerspectiveCamera,
  Sprite,
  Vector3,
  Vector4,
} from "three"

// The 3D badge is drawn with a 14px typeface on a 24px-high canvas.
const badgeHeight = 24
const gap = 3

export function overviewLabelLayout(group: Group, camera: PerspectiveCamera) {
  const labels = group.children
    .filter(
      (node): node is Sprite =>
        node instanceof Sprite &&
        typeof node.userData.overviewRoomArea === "number"
    )
    .sort((a, b) => b.userData.overviewRoomArea - a.userData.overviewRoomArea)
    .map((sprite) => ({
      sprite,
      aspect: sprite.scale.x / sprite.scale.y,
      bounds: new Box2(),
    }))

  const previousProjection = new Matrix4()
  const projection = new Matrix4()
  const world = new Vector3()
  const clip = new Vector4()
  let previousWidth = 0
  let previousHeight = 0

  return (width: number, height: number) => {
    if (!width || !height || !labels.length) return
    camera.updateMatrixWorld()
    projection.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse
    )
    if (
      width === previousWidth &&
      height === previousHeight &&
      previousProjection.equals(projection)
    )
      return
    previousWidth = width
    previousHeight = height
    previousProjection.copy(projection)

    const occupied: Box2[] = []
    for (const { sprite, aspect, bounds } of labels) {
      sprite.getWorldPosition(world)
      clip.set(world.x, world.y, world.z, 1).applyMatrix4(projection)
      sprite.visible = false
      if (clip.w <= 0 || Math.abs(clip.z) > clip.w) continue
      const x = ((clip.x / clip.w + 1) * width) / 2
      const y = ((1 - clip.y / clip.w) * height) / 2
      const halfWidth = (badgeHeight * aspect) / 2
      const halfHeight = badgeHeight / 2
      bounds.min.set(x - halfWidth - gap / 2, y - halfHeight - gap / 2)
      bounds.max.set(x + halfWidth + gap / 2, y + halfHeight + gap / 2)
      if (
        bounds.min.x < 0 ||
        bounds.max.x > width ||
        bounds.min.y < 0 ||
        bounds.max.y > height ||
        occupied.some((box) => box.intersectsBox(bounds))
      )
        continue

      const worldHeight =
        (badgeHeight * 2 * clip.w) /
        (height * camera.projectionMatrix.elements[5])
      sprite.scale.set(worldHeight * aspect, worldHeight, 1)
      sprite.visible = true
      occupied.push(bounds)
    }
  }
}
