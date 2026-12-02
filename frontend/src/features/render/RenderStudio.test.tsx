// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { sampleProject } from "../studio/data"
import { defaultPose } from "./render-math"
import { makeThumbnail } from "./render-image"
import { renderShot } from "./render-shot"
import { createMemoryAdapter, createRenderStore } from "./render-store"
import { RenderStudio } from "./RenderStudio"

vi.mock("./render-shot", () => ({ renderShot: vi.fn() }))
vi.mock("./render-image", () => ({ makeThumbnail: vi.fn() }))
vi.mock("./RenderPreview", () => ({
  RenderPreview: () => <div data-testid="preview" />,
}))

const png = new Blob(["image"], { type: "image/png" })
let host: HTMLElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  vi.mocked(makeThumbnail).mockResolvedValue(
    new Blob(["thumb"], { type: "image/jpeg" })
  )
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

async function mount(children: ReactNode) {
  await act(async () => root.render(children))
}

function button(name: string) {
  const found = [...document.querySelectorAll("button")].find(
    (item) =>
      (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name
  )
  if (!found) throw new Error(`버튼 없음: ${name}`)
  return found
}

async function click(name: string) {
  await act(async () => button(name).click())
}

function field(label: string) {
  const found = document.querySelector<HTMLInputElement>(
    `input[aria-label="${label}"]`
  )
  if (!found) throw new Error(`입력 없음: ${label}`)
  return found
}

async function press(code: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    window.dispatchEvent(
      new KeyboardEvent("keydown", { code, key: code, bubbles: true, ...init })
    )
  })
}

function setup() {
  const store = createRenderStore(createMemoryAdapter())
  const onClose = vi.fn()
  const onOpenGallery = vi.fn()
  return { store, onClose, onOpenGallery }
}

describe("렌더 스튜디오", () => {
  it("고른 설정으로 렌더링하고 저장한 뒤 다운로드와 대표 이미지와 갤러리를 제공해요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    vi.mocked(renderShot).mockResolvedValue(png)
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )

    expect(document.body.textContent).toContain("이 기기에서 렌더링해요")
    await click("4:3")
    await click("세부 설정")
    await click("2K")
    expect(document.body.textContent).toContain("출력 크기 1920 × 1440")
    await act(async () => field("자동 보정").click())
    await click("일출·일몰")
    await click("렌더링 시작")

    expect(renderShot).toHaveBeenCalledWith(
      sampleProject,
      expect.objectContaining({
        aspect: "4:3",
        resolution: "2k",
        autoTone: true,
        preset: "sunrise",
        view: "firstPerson",
      }),
      expect.objectContaining({
        signal: expect.any(AbortSignal),
        onProgress: expect.any(Function),
      })
    )
    const [saved] = await store.listRenders({ projectId: sampleProject.id })
    expect(saved).toMatchObject({
      width: 1920,
      height: 1440,
      kind: "still",
      resolution: "2k",
      projectName: sampleProject.name,
    })
    expect(document.body.textContent).toContain("갤러리에 저장했어요")
    expect(
      document.querySelector("a[download]")?.getAttribute("download")
    ).toMatch(/\.png$/)

    await click("대표 이미지로 설정")
    expect(await store.getCover(sampleProject.id)).toBe(saved.id)
    await click("갤러리에서 보기")
    expect(onOpenGallery).toHaveBeenCalledOnce()
  })

  it("진행률을 보여 주고 취소하면 저장하지 않아요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    let finish: (blob: Blob) => void = () => {}
    vi.mocked(renderShot).mockImplementation((_project, _settings, options) => {
      options?.onProgress?.(0.45)
      return new Promise<Blob>((resolve) => {
        finish = resolve
      })
    })
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    await click("렌더링 시작")
    expect(document.body.textContent).toContain("45%")
    await click("렌더링 취소")
    expect(vi.mocked(renderShot).mock.calls[0][2]?.signal?.aborted).toBe(true)
    await act(async () => finish(png))
    expect(await store.listRenders()).toEqual([])
    expect(document.body.textContent).not.toContain("갤러리에 저장했어요")
  })

  it("렌더링 오류를 알려요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    vi.mocked(renderShot).mockRejectedValue(
      new Error("이 브라우저에서 WebGL을 시작하지 못해 렌더링하지 못했어요.")
    )
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    await click("렌더링 시작")
    expect(document.querySelector('[role="alert"]')?.textContent).toContain(
      "WebGL"
    )
  })

  it("파노라마는 2:1 크기로 렌더링해요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    vi.mocked(renderShot).mockResolvedValue(png)
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    const select = document.querySelector<HTMLSelectElement>(
      'select[aria-label="뷰 선택"]'
    )
    if (!select) throw new Error("뷰 선택 없음")
    await act(async () => {
      select.value = "panorama"
      select.dispatchEvent(new Event("change", { bubbles: true }))
    })
    await click("렌더링 시작")
    const [saved] = await store.listRenders()
    expect(saved).toMatchObject({
      kind: "panorama",
      width: 2048,
      height: 1024,
      viewLabel: "파노라마",
    })
  })

  it("키보드로 카메라를 움직이고 높이와 각도 필드에 반영해요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    const height = Number(field("카메라 높이").value)
    const angle = Number(field("카메라 각도").value)
    await press("KeyR")
    expect(Number(field("카메라 높이").value)).toBeCloseTo(height + 0.05, 5)
    await press("KeyE")
    expect(Number(field("카메라 각도").value)).toBe((angle + 5) % 360)
    await click("세부 조정")
    await click("왼쪽으로 돌기 (Q)")
    expect(Number(field("카메라 각도").value)).toBe(angle)
  })

  it("현재 뷰를 저장하고 다시 불러와요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    const angle = field("카메라 각도").value
    await click("현재 뷰 저장")
    expect(document.body.textContent).toContain("뷰 1")
    expect(await store.listSavedViews(sampleProject.id)).toHaveLength(1)
    await press("KeyE")
    await click("뷰 1 불러오기")
    expect(field("카메라 각도").value).toBe(angle)
  })

  it("Esc로 나가고 렌더링 중이면 먼저 확인해요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    vi.mocked(renderShot).mockImplementation(() => new Promise<Blob>(() => {}))
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    await click("렌더링 시작")
    await press("Escape", { key: "Escape" })
    expect(onClose).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain("렌더링을 멈추고 나갈까요?")
    await click("멈추고 나가기")
    expect(onClose).toHaveBeenCalledOnce()
  })

  it("렌더링 중이 아니면 Esc로 바로 나가요", async () => {
    const { store, onClose, onOpenGallery } = setup()
    await mount(
      <RenderStudio
        project={sampleProject}
        store={store}
        onClose={onClose}
        onOpenGallery={onOpenGallery}
      />
    )
    await press("Escape", { key: "Escape" })
    expect(onClose).toHaveBeenCalledOnce()
  })
})

async function input(label: string, value: string) {
  const node = field(label)
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set?.call(node, value)
    node.dispatchEvent(new Event("input", { bubbles: true }))
    node.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

async function slide(label: string, value: number) {
  const thumb = document.querySelector<HTMLElement>(
    `[role="slider"][aria-label="${label}"]`
  )
  if (!thumb) throw new Error(`슬라이더 없음: ${label}`)
  const now = () => Number(thumb.getAttribute("aria-valuenow"))
  const press = (key: string) =>
    act(async () => {
      thumb.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))
    })
  // Big steps first, then single steps, so a long slide stays a few updates.
  for (let guard = 0; guard < 100 && now() !== value; guard++) {
    const before = now()
    const up = before < value
    await press(up ? "PageUp" : "PageDown")
    if (now() === before || now() < value !== up) {
      if (now() !== before) await press(up ? "PageDown" : "PageUp")
      break
    }
  }
  for (let guard = 0; guard < 1000 && now() !== value; guard++)
    await press(now() < value ? "ArrowRight" : "ArrowLeft")
  expect(now(), label).toBe(value)
}

it("카메라 수치와 조명 설정을 렌더샷에 적용해요", async () => {
  vi.mocked(renderShot).mockResolvedValue(png)
  await mount(<RenderStudio project={sampleProject} {...setup()} />)
  await click("일출·일몰")
  await click("세부 설정")
  await slide("월", 6)
  await slide("시간", 18.25)
  await slide("햇빛 강도", 0.7)
  await slide("색온도", 4100)
  await slide("환경 강도", 0.8)
  await slide("수평 회전", 45)
  await act(async () => field("자동 초점").click())
  await act(async () => field("자동 가구 조명").click())
  await slide("카메라 높이 조절", 2.5)
  expect(field("카메라 높이").value).toBe("2.5")
  await input("카메라 높이", "1.35")
  await input("카메라 각도", "123")
  await slide("시야각 조절", 89)
  expect(field("시야각").value).toBe("89")
  await input("시야각", "75")
  await click("세부 조정")
  await input("앞쪽 잘림 거리", "0.8")
  await click("렌더링 시작")
  expect(renderShot).toHaveBeenCalledWith(
    sampleProject,
    expect.objectContaining({
      preset: "manual",
      sun: { month: 6, hour: 18.25, intensity: 0.7 },
      environment: { temperature: 4100, intensity: 0.8, rotation: 45 },
      autoFocus: true,
      furnitureLighting: true,
      pose: expect.objectContaining({
        height: 1.35,
        yaw: 123,
        fov: 75,
        near: 0.8,
      }),
    }),
    expect.anything()
  )
})

it("미니맵에서 카메라를 끌어 옮기고 방향을 바꾸며 화살표로 조작해요", async () => {
  const { store, ...props } = setup()
  await mount(<RenderStudio project={sampleProject} store={store} {...props} />)
  const map = document.querySelector<SVGSVGElement>(
    'svg[aria-label="카메라 미니맵"]'
  )
  const dot = map?.querySelector(".render-camera-dot")
  if (!map || !dot) throw new Error("카메라 미니맵 없음")
  const rect = new DOMRect(10, 20, 280, 170)
  vi.spyOn(map, "getBoundingClientRect").mockReturnValue(rect)
  const pointer = (node: Element, type: string, x: number, y: number) =>
    node.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        bubbles: true,
        clientX: rect.x + x,
        clientY: rect.y + y,
      })
    )
  const x = Number(dot.getAttribute("cx"))
  const y = Number(dot.getAttribute("cy"))
  await act(async () => {
    pointer(dot, "pointerdown", x, y)
    pointer(map, "pointermove", 140, 85)
    pointer(map, "pointerup", 140, 85)
  })
  expect(Number(dot.getAttribute("cx"))).toBeCloseTo(140)
  expect(Number(dot.getAttribute("cy"))).toBeCloseTo(85)
  await act(async () => {
    pointer(map, "pointerdown", 140, 55)
    pointer(map, "pointermove", 180, 85)
    pointer(map, "pointerup", 180, 85)
  })
  expect(field("카메라 각도").value).toBe("90")
  await act(async () => {
    map.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true })
    )
    map.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowRight",
        shiftKey: true,
        bubbles: true,
      })
    )
  })
  await click("현재 뷰 저장")
  const [view] = await store.listSavedViews(sampleProject.id)
  expect(view.pose).toMatchObject({ x: 0, z: -0.2, yaw: 95 })
})

it("Ctrl+C로 뷰를 저장하고 이름을 바꾸고 적용하고 삭제해요", async () => {
  const { store, ...props } = setup()
  const pose = defaultPose(sampleProject.room)
  await mount(<RenderStudio project={sampleProject} store={store} {...props} />)
  await press("KeyC", { key: "c", ctrlKey: true })
  expect(await store.listSavedViews(sampleProject.id)).toHaveLength(1)
  await click("뷰 1 이름 바꾸기")
  await input("저장 뷰 이름", "창가")
  await click("이름 저장")
  expect(await store.listSavedViews(sampleProject.id)).toMatchObject([
    { name: "창가", pose },
  ])
  await press("KeyE")
  await click("창가 불러오기")
  expect(field("카메라 각도").value).toBe(String(pose.yaw))
  await click("창가 삭제")
  expect(await store.listSavedViews(sampleProject.id)).toEqual([])
})

it("편집 화면의 위에서 본 카메라도 읽기 쉬운 각도와 범위 안의 높이로 보여 줘요", async () => {
  const { store, onClose, onOpenGallery } = setup()
  await mount(
    <RenderStudio
      project={structuredClone(sampleProject)}
      currentPose={{
        ...defaultPose(sampleProject.room),
        yaw: -35.537677791974374,
        height: 19.724,
      }}
      store={store}
      onClose={onClose}
      onOpenGallery={onOpenGallery}
    />
  )
  expect(field("카메라 각도").value).toBe("324.5")
  const height = field("카메라 높이")
  expect(Number(height.value)).toBe(19.72)
  expect(Number(height.value)).toBeLessThanOrEqual(Number(height.max))
})

it("해상도는 기본, 2K, 4K만 골라요", async () => {
  const { store, onClose, onOpenGallery } = setup()
  await mount(
    <RenderStudio
      project={structuredClone(sampleProject)}
      store={store}
      onClose={onClose}
      onOpenGallery={onOpenGallery}
    />
  )
  await click("세부 설정")
  const section = [...document.querySelectorAll("fieldset")].find(
    (item) => item.querySelector("legend")?.textContent === "해상도"
  )!
  const labels = [...section.querySelectorAll("button")].map(
    (item) => item.textContent?.trim() ?? ""
  )
  expect(labels).toEqual(["기본", "2K", "4K"])
  expect(section.textContent).toContain("출력 크기 960 × 540")
})
