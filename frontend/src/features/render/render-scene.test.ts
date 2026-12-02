// @vitest-environment happy-dom
import * as THREE from "three"
import { BokehPass } from "three/addons/postprocessing/BokehPass.js"
import { describe, expect, it, vi } from "vite-plus/test"

import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js"

import * as furnitureModels from "../studio/furniture-models"
import { sampleProject } from "../studio/data"
import { buildRoomModel } from "../studio/room-builder"
import type { Project } from "../studio/types"
import { applyPreset, defaultRenderSettings, sunDirection } from "./render-math"
import { createRenderScene, createShotCamera } from "./render-scene"

const room = buildRoomModel({
  rooms: [{ id: "living", name: "거실", x: 0, z: 0, width: 10, depth: 4 }],
  wallHeight: 2.4,
})
const wideProject: Project = { ...sampleProject, room, furniture: [] }

describe("렌더 장면", () => {
  it("방 이름표와 격자 없이 집과 가구를 담아요", () => {
    const built = createRenderScene(sampleProject, defaultRenderSettings(), {
      loadModels: false,
    })
    const found: string[] = []
    built.scene.traverse((object) => {
      if (object instanceof THREE.Sprite) found.push("sprite")
      if (object instanceof THREE.GridHelper) found.push("grid")
      if (object.userData.furnitureId)
        found.push(String(object.userData.furnitureId))
    })
    expect(found).not.toContain("sprite")
    expect(found).not.toContain("grid")
    expect(found).toEqual(
      expect.arrayContaining(sampleProject.furniture.map((item) => item.id))
    )
    built.dispose()
  })

  it("햇빛 방향과 색온도와 그림자 크기를 설정에서 가져와요", () => {
    const settings = { ...defaultRenderSettings(), resolution: "4k" as const }
    settings.sun = { month: 6, hour: 12, intensity: 1 }
    const built = createRenderScene(sampleProject, settings, {
      loadModels: false,
    })
    const direction = built.sun.position
      .clone()
      .sub(built.sun.target.position)
      .normalize()
    const expected = sunDirection(6, 12, settings.environment.rotation)
    expect(direction.x).toBeCloseTo(expected[0])
    expect(direction.y).toBeCloseTo(expected[1])
    expect(direction.z).toBeCloseTo(expected[2])
    expect(built.sun.castShadow).toBe(true)
    expect(built.sun.shadow.mapSize.x).toBeGreaterThanOrEqual(4096)

    built.update({ ...settings, sun: { month: 6, hour: 23, intensity: 1 } })
    expect(built.sun.intensity).toBe(0)

    built.update({
      ...settings,
      environment: { ...settings.environment, temperature: 2700 },
    })
    expect(built.hemisphere.color.b).toBeLessThan(built.hemisphere.color.r)
    built.dispose()
  })

  it("자동 가구 라이팅은 램프 근처에 따뜻한 빛을 더해요", () => {
    const lamp = {
      id: "lamp-1",
      catalogId: "lamp-arc",
      name: "아크 플로어 램프",
      category: "장식" as const,
      x: 2,
      z: 2,
      rotation: 0,
      color: "#B7A788",
    }
    const project = {
      ...sampleProject,
      furniture: [...sampleProject.furniture, lamp],
    }
    const off = createRenderScene(
      project,
      { ...defaultRenderSettings(), furnitureLighting: false },
      { loadModels: false }
    )
    expect(off.lampLights.filter((light) => light.visible)).toHaveLength(0)
    off.update({ ...defaultRenderSettings(), furnitureLighting: true })
    const visible = off.lampLights.filter((light) => light.visible)
    expect(visible).toHaveLength(1)
    expect(visible[0].color.r).toBeGreaterThan(visible[0].color.b)
    off.dispose()
  })
})

describe("촬영 카메라", () => {
  it.each(["top", "orbit"] as const)(
    "%s 시점은 집 전체를 프레임에 담아요",
    (view) => {
      for (const aspect of [16 / 9, 9 / 16, 1]) {
        const camera = createShotCamera(
          wideProject,
          { ...defaultRenderSettings(), view },
          aspect
        )
        camera.updateMatrixWorld()
        for (const [x, z] of room.outline) {
          for (const y of [0, room.wallHeight]) {
            const projected = new THREE.Vector3(x - 5, y, z - 2).project(camera)
            expect(Math.abs(projected.x)).toBeLessThan(1)
            expect(Math.abs(projected.y)).toBeLessThan(1)
          }
        }
      }
    }
  )

  it("일인칭 카메라는 높이와 각도와 시야각과 클립을 그대로 써요", () => {
    const settings = defaultRenderSettings()
    settings.pose = {
      x: 1,
      z: -0.5,
      height: 1.2,
      yaw: 90,
      pitch: 0,
      fov: 70,
      near: 0.8,
    }
    const camera = createShotCamera(wideProject, settings, 16 / 9)
    camera.updateMatrixWorld()
    expect(camera.position.toArray()).toEqual([1, 1.2, -0.5])
    expect(camera.fov).toBe(70)
    expect(camera.near).toBe(0.8)
    const forward = camera.getWorldDirection(new THREE.Vector3())
    expect(forward.x).toBeCloseTo(1)
    expect(forward.z).toBeCloseTo(0)
  })
})

it("밤에 집 안을 따뜻한 조명으로 밝히고 빠르게 모드에서는 작은 그림자 맵을 써요", () => {
  const settings = {
    ...defaultRenderSettings(),
    preset: "night" as const,
    quality: "빠르게" as const,
    resolution: "4k" as const,
  }
  const built = createRenderScene(wideProject, settings, { loadModels: false })
  try {
    expect(built.sun.shadow.mapSize.x).toBeLessThan(4096)
    const lights = built.scene.children
      .filter((item) => item instanceof THREE.PointLight)
      .filter((item) => item.visible)
    expect(lights.length).toBeGreaterThan(0)
    expect(lights[0].color.r).toBeGreaterThan(lights[0].color.b)
  } finally {
    built.dispose()
  }
})

it("자동 초점은 클립 뒤 화면 중앙에 보이는 피사체에 BokehPass를 맞춰요", () => {
  const settings = defaultRenderSettings()
  settings.pose = { ...settings.pose, x: 1.2, yaw: 90, near: 1, height: 1.3 }
  const built = createRenderScene(wideProject, settings, { loadModels: false })
  const camera = createShotCamera(wideProject, settings, 16 / 9)
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, 0.1, 0.1),
    new THREE.MeshBasicMaterial()
  )
  box.position.set(1.6, 1.3, 0)
  built.focusTargets[0].add(box)
  expect(built.createFocusPass(camera)).toBeNull()
  built.update({ ...settings, autoFocus: true })
  const pass = built.createFocusPass(camera)
  expect(pass).toBeInstanceOf(BokehPass)
  expect(pass?.materialBokeh.uniforms.focus.value).toBeCloseTo(3.7)
  pass?.dispose()
  built.dispose()
})

it("환경 회전은 환경광 방향도 회전시켜요", () => {
  const settings = defaultRenderSettings()
  const built = createRenderScene(wideProject, settings, { loadModels: false })
  const direction = built.hemisphere.position.clone()
  built.update({
    ...settings,
    environment: { ...settings.environment, rotation: 90 },
  })
  expect(built.hemisphere.position.distanceTo(direction)).toBeGreaterThan(0.1)
  built.dispose()
})

it("lights the scene with a PMREM and dims the environment at night", () => {
  const settings = applyPreset(defaultRenderSettings(), "day")
  const target = new THREE.WebGLRenderTarget()
  const generator = vi
    .spyOn(THREE.PMREMGenerator.prototype, "fromScene")
    .mockReturnValue(target)
  const dispose = vi.spyOn(target, "dispose")
  const built = createRenderScene(sampleProject, settings, {
    loadModels: false,
    renderer: THREE.WebGLRenderer.prototype,
  })
  try {
    expect(generator).toHaveBeenCalledWith(
      expect.any(RoomEnvironment),
      expect.any(Number)
    )
    expect(built.scene.environment).toBe(target.texture)
    const dayIntensity = built.scene.environmentIntensity
    built.update(applyPreset(settings, "night"))
    expect(built.scene.environmentIntensity).toBeLessThan(dayIntensity)
  } finally {
    built.dispose()
    generator.mockRestore()
  }
  expect(dispose).toHaveBeenCalledOnce()
})

it("fits the sun shadow to the house in light space", () => {
  const settings = applyPreset(defaultRenderSettings(), "day")
  const built = createRenderScene(wideProject, settings, { loadModels: false })
  try {
    const { sun } = built
    built.scene.updateMatrixWorld(true)
    sun.shadow.updateMatrices(sun)
    const clipBounds = new THREE.Box3()
    for (const x of [-5, 5]) {
      for (const y of [0, room.wallHeight]) {
        for (const z of [-2, 2]) {
          clipBounds.expandByPoint(
            new THREE.Vector3(x, y, z).project(sun.shadow.camera)
          )
        }
      }
    }
    for (const axis of ["x", "y", "z"] as const) {
      expect(clipBounds.min[axis]).toBeGreaterThanOrEqual(-1)
      expect(clipBounds.max[axis]).toBeLessThanOrEqual(1)
      expect(clipBounds.max[axis] - clipBounds.min[axis]).toBeGreaterThan(1.35)
    }
  } finally {
    built.dispose()
  }
})

it("lights window openings by day and turns placed lamps on in the night preset", () => {
  const lamp = { ...sampleProject.furniture[0], catalogId: "lamp-arc" }
  const project = { ...sampleProject, furniture: [lamp] }
  const settings = applyPreset(defaultRenderSettings(), "day")
  const built = createRenderScene(project, settings, { loadModels: false })
  try {
    const windows = built.scene.children.filter(
      (object) => object instanceof THREE.RectAreaLight
    )
    expect(windows.length).toBeGreaterThan(0)
    expect(windows.some((light) => light.intensity > 0)).toBe(true)
    expect(built.lampLights[0].visible).toBe(false)
    built.update(applyPreset(settings, "night"))
    expect(windows.every((light) => light.intensity === 0)).toBe(true)
    expect(built.lampLights[0].visible).toBe(true)
    expect(built.lampLights[0].color.r).toBeGreaterThan(
      built.lampLights[0].color.b
    )
  } finally {
    built.dispose()
  }
})

it("owns the furniture finish and upholstery normals while preserving the editor asset", async () => {
  const map = new THREE.Texture()
  const source = new THREE.MeshStandardMaterial({
    name: "carpet",
    map,
    envMapIntensity: 0.25,
  })
  const geometry = new THREE.BoxGeometry()
  const asset = new THREE.Mesh(geometry, source)
  asset.userData.sharedAsset = true
  const disposeSource = vi.spyOn(source, "dispose")
  const disposeMap = vi.spyOn(map, "dispose")
  const disposeGeometry = vi.spyOn(geometry, "dispose")
  const upgrade = vi
    .spyOn(furnitureModels, "upgradeFurnitureModel")
    .mockImplementation(async (group, _item, _current, _dispose, onLoaded) => {
      await Promise.resolve()
      group.add(asset)
      onLoaded()
      return true
    })
  const project = {
    ...sampleProject,
    furniture: sampleProject.furniture.slice(0, 1),
  }
  const built = createRenderScene(project, defaultRenderSettings())
  try {
    await built.ready
    expect(asset.material).not.toBe(source)
    expect(asset.geometry).not.toBe(geometry)
    expect(asset.material.envMapIntensity).not.toBe(source.envMapIntensity)
    expect(asset.material.map).toBe(map)
    expect(source.envMapIntensity).toBe(0.25)
    const disposeClone = vi.spyOn(asset.material, "dispose")
    const disposeRenderGeometry = vi.spyOn(asset.geometry, "dispose")
    built.dispose()
    expect(disposeClone).toHaveBeenCalledOnce()
    expect(disposeRenderGeometry).toHaveBeenCalledOnce()
    expect(disposeSource).not.toHaveBeenCalled()
    expect(disposeMap).not.toHaveBeenCalled()
    expect(disposeGeometry).not.toHaveBeenCalled()
  } finally {
    upgrade.mockRestore()
  }
})

it("keeps the ceiling in an eye-level editor shot and hides it overhead", () => {
  const settings = { ...defaultRenderSettings(), currentCamera: true }
  const built = createRenderScene(wideProject, settings, { loadModels: false })
  const ceilingVisible = () =>
    built.focusTargets[0].children.some(
      (object) =>
        object instanceof THREE.Mesh &&
        object.position.y === room.wallHeight &&
        object.visible
    )
  try {
    expect(ceilingVisible()).toBe(true)
    built.update({ ...settings, view: "top" })
    expect(ceilingVisible()).toBe(false)
  } finally {
    built.dispose()
  }
})
