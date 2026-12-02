import * as THREE from "three"
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js"
import { OutputPass } from "three/addons/postprocessing/OutputPass.js"

import { describe, expect, it, vi } from "vite-plus/test"

import { sampleProject } from "../studio/data"
import { LampBloomPass } from "./lamp-bloom-pass"
import { defaultRenderSettings } from "./render-math"
import { createStillPasses, renderShot } from "./render-shot"

describe("렌더샷 촬영", () => {
  it("WebGL을 쓸 수 없으면 한국어로 알려요", async () => {
    await expect(
      renderShot(sampleProject, defaultRenderSettings(), {
        createRenderer: () => {
          throw new Error("Error creating WebGL context.")
        },
      })
    ).rejects.toThrow(/WebGL.*렌더링하지 못했어요/)
  })

  it("시작 전에 취소하면 렌더러를 만들지 않아요", async () => {
    const controller = new AbortController()
    controller.abort()
    const createRenderer = vi.fn()
    await expect(
      renderShot(sampleProject, defaultRenderSettings(), {
        signal: controller.signal,
        createRenderer,
      })
    ).rejects.toMatchObject({ name: "AbortError" })
    expect(createRenderer).not.toHaveBeenCalled()
  })
})

it.each(["고품질", "빠르게"] as const)(
  "adds room-scale AO only for 고품질 (%s)",
  (quality) => {
    const passes = createStillPasses(
      {
        scene: new THREE.Scene(),
        createFocusPass: () => null,
        hasEmissiveShades: true,
      },
      new THREE.PerspectiveCamera(),
      { ...defaultRenderSettings(), quality },
      { width: 960, height: 540 }
    )
    try {
      const ao = passes.find((pass) => pass instanceof GTAOPass)
      if (quality === "고품질") {
        expect(ao).toBeInstanceOf(GTAOPass)
        expect(ao?.gtaoMaterial.uniforms.thickness.value).toBeLessThan(0.4)
      } else {
        expect(ao).toBeUndefined()
      }
      expect(passes.some((pass) => pass instanceof LampBloomPass)).toBe(true)
      expect(passes.at(-1)).toBeInstanceOf(OutputPass)
    } finally {
      for (const pass of passes) pass.dispose()
    }
  }
)
