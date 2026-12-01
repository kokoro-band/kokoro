import { Group, PerspectiveCamera, Sprite } from "three"
import { expect, it } from "vite-plus/test"
import { overviewLabelLayout } from "./overview-labels"

function room(group: Group, area: number, x: number, z: number) {
  const sprite = new Sprite()
  sprite.scale.set(0.9, 0.32, 1)
  sprite.position.set(x, 0, z)
  sprite.userData.overviewRoomArea = area
  group.add(sprite)
  return sprite
}

function pixelHeight(
  sprite: Sprite,
  camera: PerspectiveCamera,
  height: number
) {
  const depth = -sprite.position.clone().applyMatrix4(camera.matrixWorldInverse)
    .z
  return (
    (height * camera.projectionMatrix.elements[5] * sprite.scale.y) /
    (2 * depth)
  )
}

it("keeps distant and near room names the same size after resize and zoom", () => {
  const group = new Group()
  const near = room(group, 12, -1, -4)
  const far = room(group, 8, 2, -12)
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  const update = overviewLabelLayout(group, camera)
  for (const height of [600, 900]) {
    camera.zoom = height / 600
    camera.updateProjectionMatrix()
    update(600, height)
    for (const sprite of [near, far]) {
      expect(sprite.visible).toBe(true)
      expect(pixelHeight(sprite, camera, height)).toBeCloseTo(24)
    }
  }
})

it("gives a crowded label space to the larger room and restores the other when zooming in", () => {
  const group = new Group()
  const small = room(group, 2, 0.7, -9)
  const large = room(group, 12, -0.7, -9)
  const interior = new Sprite()
  interior.visible = false
  interior.scale.setScalar(0.15)
  group.add(interior)
  const camera = new PerspectiveCamera(50, 1, 0.1, 100)
  const update = overviewLabelLayout(group, camera)
  update(390, 390)
  expect(large.visible).toBe(true)
  expect(small.visible).toBe(false)
  camera.zoom = 2
  camera.updateProjectionMatrix()
  update(390, 390)
  expect(small.visible).toBe(true)
  expect(interior.visible).toBe(false)
  expect(interior.scale.y).toBe(0.15)
})
