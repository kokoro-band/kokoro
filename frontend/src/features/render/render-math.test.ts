import { describe, expect, it } from "vite-plus/test"

import { buildRoomModel } from "../studio/room-builder"
import type { RoomModel } from "../studio/types"
import {
  applyPreset,
  autoExposure,
  defaultRenderSettings,
  keyAction,
  kelvinToRgb,
  movePose,
  planTiles,
  supersampleFactor,
  poseFromEditorCamera,
  renderDimensions,
  roomEyePose,
  solarPosition,
  sunDirection,
} from "./render-math"

const room = buildRoomModel({
  rooms: [{ id: "living", name: "거실", x: 0, z: 0, width: 10, depth: 4 }],
  wallHeight: 2.4,
})

describe("해상도와 화면 비율", () => {
  it("긴 변을 해상도에 맞추고 비율에 따라 짧은 변을 정해요", () => {
    expect(renderDimensions("standard", "16:9")).toEqual({
      width: 960,
      height: 540,
    })
    expect(renderDimensions("standard", "9:16")).toEqual({
      width: 540,
      height: 960,
    })
    expect(renderDimensions("2k", "4:3")).toEqual({ width: 1920, height: 1440 })
    expect(renderDimensions("4k", "1:1")).toEqual({ width: 3840, height: 3840 })
  })

  it("파노라마는 비율과 관계없이 2:1로 렌더링해요", () => {
    expect(renderDimensions("standard", "1:1", "panorama")).toEqual({
      width: 2048,
      height: 1024,
    })
    expect(renderDimensions("4k", "9:16", "panorama")).toEqual({
      width: 6144,
      height: 3072,
    })
  })

  it("한 번에 그릴 수 없는 크기는 겹치지 않는 타일로 나눠요", () => {
    expect(planTiles(1920, 1080, 4096)).toEqual([
      { x: 0, y: 0, width: 1920, height: 1080 },
    ])
    const tiles = planTiles(6144, 3072, 4096)
    expect(tiles).toHaveLength(2)
    expect(tiles.reduce((sum, tile) => sum + tile.width * tile.height, 0)).toBe(
      6144 * 3072
    )
    expect(
      tiles.every((tile) => tile.width <= 4096 && tile.height <= 4096)
    ).toBe(true)
  })
})

describe("햇빛과 색온도", () => {
  it("서울 위도에서 계절과 시간에 맞는 태양 고도를 계산해요", () => {
    const summer = solarPosition(6, 12)
    const winter = solarPosition(12, 12)
    expect(summer.elevation).toBeGreaterThan(73)
    expect(summer.elevation).toBeLessThan(78)
    expect(winter.elevation).toBeGreaterThan(27)
    expect(winter.elevation).toBeLessThan(32)
    expect(summer.azimuth).toBeCloseTo(180, 0)
    expect(solarPosition(9, 9).azimuth).toBeLessThan(180)
    expect(solarPosition(9, 16).azimuth).toBeGreaterThan(180)
    expect(solarPosition(9, 23).elevation).toBeLessThan(0)
  })

  it("정오의 해는 남쪽(+z) 위에 있고 수평 회전으로 방향이 돌아가요", () => {
    const [x, y, z] = sunDirection(6, 12, 0)
    expect(y).toBeGreaterThan(0.9)
    expect(z).toBeGreaterThan(0)
    expect(Math.hypot(x, y, z)).toBeCloseTo(1)
    const [rx, , rz] = sunDirection(3, 12, 90)
    expect(rx).toBeLessThan(0)
    expect(Math.abs(rz)).toBeLessThan(0.05)
  })

  it("켈빈 색온도를 RGB로 바꿔요", () => {
    const neutral = kelvinToRgb(6600)
    neutral.forEach((channel) => expect(channel).toBeGreaterThan(0.95))
    const warm = kelvinToRgb(2700)
    expect(warm[0]).toBe(1)
    expect(warm[2]).toBeLessThan(0.6)
    const cool = kelvinToRgb(10000)
    expect(cool[2]).toBe(1)
    expect(cool[0]).toBeLessThan(0.85)
  })

  it("사전 설정은 시간과 색온도를 바꾸고 직접 조절하면 수동이 돼요", () => {
    const base = defaultRenderSettings()
    const sunrise = applyPreset(base, "sunrise")
    expect(sunrise.preset).toBe("sunrise")
    expect(sunrise.sun.hour).toBeLessThan(8)
    expect(sunrise.environment.temperature).toBeLessThan(4000)
    expect(applyPreset(base, "day").sun.hour).toBeGreaterThan(11)
    expect(applyPreset(sunrise, "manual")).toEqual({
      ...sunrise,
      preset: "manual",
    })
  })

  it("자동 보정은 어두운 장면을 밝히고 밝은 장면을 낮춰요", () => {
    const pixels = (value: number) =>
      new Uint8Array(
        Array.from({ length: 64 }, (_, index) =>
          index % 4 === 3 ? 255 : value
        )
      )
    expect(autoExposure(pixels(40), 1)).toBeGreaterThan(1.5)
    expect(autoExposure(pixels(250), 1)).toBeLessThan(1)
    expect(autoExposure(pixels(118), 1)).toBeCloseTo(1, 1)
    expect(autoExposure(pixels(0), 1)).toBeLessThanOrEqual(2.5)
  })
})

describe("일인칭 카메라", () => {
  const model: RoomModel = {
    ...room,
    walls: [{ id: "entry-wall", a: [0, 0], b: [10, 0], thickness: 0.15 }],
    openings: [
      {
        id: "entry",
        wallId: "entry-wall",
        type: "door",
        from: 1,
        to: 2,
        bottom: 0,
        top: 2,
      },
    ],
  }

  it("방 입구 안쪽 1.6m 높이에서 방 중심을 바라봐요", () => {
    const pose = roomEyePose(model, 0)
    expect(pose.height).toBe(1.6)
    expect(pose.x).toBeCloseTo(-3.5)
    expect(pose.z).toBeGreaterThan(-2)
    expect(pose.z).toBeLessThan(-1.4)
    expect(pose.yaw).toBeGreaterThan(90)
    expect(pose.yaw).toBeLessThan(180)
  })

  it("문이 없는 방도 방 안에서 중심을 바라봐요", () => {
    const pose = roomEyePose(room, 0)
    expect(Math.abs(pose.x)).toBeLessThan(5)
    expect(Math.abs(pose.z)).toBeLessThan(2)
  })

  it("WASD와 QE와 RF로 움직이고 높이는 0~2800mm로 제한해요", () => {
    const start = {
      ...defaultRenderSettings().pose,
      x: 0,
      z: 0,
      yaw: 0,
      height: 1.6,
    }
    const forward = movePose(start, "forward", model)
    expect(forward.z).toBeLessThan(0)
    expect(forward.x).toBeCloseTo(0)
    const right = movePose(start, "right", model)
    expect(right.x).toBeGreaterThan(0)
    expect(movePose(start, "turnRight", model).yaw).toBe(5)
    expect(movePose(start, "turnLeft", model).yaw).toBe(355)
    expect(movePose(start, "up", model).height).toBeCloseTo(1.65)
    let low = start
    for (let index = 0; index < 100; index++) low = movePose(low, "down", model)
    expect(low.height).toBe(0)
    let far = start
    for (let index = 0; index < 100; index++)
      far = movePose(far, "forward", model)
    expect(far.z).toBeGreaterThanOrEqual(-model.bounds.depth / 2)
  })

  it("키보드 코드로 동작을 찾아요", () => {
    expect(keyAction("KeyW")).toBe("forward")
    expect(keyAction("KeyQ")).toBe("turnLeft")
    expect(keyAction("KeyF")).toBe("down")
    expect(keyAction("KeyZ")).toBeNull()
  })

  it("편집기 카메라가 보던 방향을 집 안 눈높이 시점으로 옮겨요", () => {
    const pose = poseFromEditorCamera(model, {
      position: [0, 11, 7],
      target: [0, 0.25, 0],
    })
    expect(pose.yaw).toBeCloseTo(0)
    expect(pose.height).toBe(1.6)
    expect(Math.abs(pose.z)).toBeLessThanOrEqual(2)
  })
})

it("HD, FHD, QHD의 가로 픽셀을 유지하고 파노라마는 2:1이에요", () => {
  expect(renderDimensions("HD", "16:9")).toEqual({ width: 1280, height: 720 })
  expect(renderDimensions("FHD", "4:3")).toEqual({ width: 1920, height: 1440 })
  expect(renderDimensions("QHD", "1:1")).toEqual({ width: 2560, height: 2560 })
  expect(renderDimensions("QHD", "1:1", "panorama")).toEqual({
    width: 2560,
    height: 1280,
  })
})

it.each([
  ["sunrise", 6, 6.5, 3200, 0.9, 0.8],
  ["morning", 9, 9, 5200, 1, 1],
  ["day", 6, 13, 6500, 1.1, 1.1],
  ["evening", 9, 17, 3300, 1, 0.8],
  ["night", 12, 21, 2700, 0, 0.35],
] as const)(
  "%s 프리셋의 월, 시간, 색온도와 강도를 적용해요",
  (preset, month, hour, temperature, sun, ambient) => {
    const base = defaultRenderSettings()
    base.sun.month = 2
    base.environment.rotation = 35
    expect(applyPreset(base, preset)).toMatchObject({
      preset,
      sun: { month, hour, intensity: sun },
      environment: { temperature, intensity: ambient, rotation: 35 },
    })
  }
)

it("supersamples only stills that fit within the GPU limits", () => {
  expect(supersampleFactor({ width: 1920, height: 1080 }, 4096, "still")).toBe(
    2
  )
  expect(supersampleFactor({ width: 1920, height: 1080 }, 2048, "still")).toBe(
    1
  )
  expect(supersampleFactor({ width: 1080, height: 2049 }, 4096, "still")).toBe(
    1
  )
  expect(supersampleFactor({ width: 960, height: 540 }, 4096, "panorama")).toBe(
    1
  )
})

it("keeps a bright window from deciding the exposure of the room", () => {
  const sample = Array.from({ length: 100 }, (_, index) =>
    index < 18 ? [255, 255, 255, 255] : [118, 118, 118, 255]
  ).flat()
  expect(autoExposure(sample, 1)).toBeCloseTo(1, 1)
})
