// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { PhotoMeasureError, type measurePhoto } from "../photo-measure"
import type { PhotoCandidate as Candidate } from "../photo-candidates"
import { makeFurnitureModel } from "../scene-models"
import type { Furniture } from "../types"
import { PhotoFurnitureDialog } from "./PhotoFurnitureDialog"

const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function setup(
  measure: typeof measurePhoto,
  detect = vi.fn(
    async (_photo: File, _signal: AbortSignal): Promise<Candidate[]> => []
  ),
  canPlace = true
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo")
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    container.remove()
  })
  const added: Furniture[] = []
  const openChange = vi.fn()
  act(() =>
    root.render(
      <PhotoFurnitureDialog
        detect={detect}
        open
        onOpenChange={openChange}
        onAdd={(item) => {
          if (canPlace) added.push(item)
          return canPlace
        }}
        measure={measure}
      />
    )
  )
  const dialog = () => document.querySelector('[role="dialog"]')!
  const button = (name: string) =>
    [...dialog().querySelectorAll<HTMLButtonElement>("button")].find(
      (item) => item.textContent?.trim() === name
    )
  const field = (label: string) =>
    [...dialog().querySelectorAll<HTMLInputElement>("input")].find((input) =>
      document
        .getElementById(input.getAttribute("aria-labelledby") ?? "")
        ?.textContent?.trim()
        .startsWith(label)
    )!
  return { dialog, button, field, added, openChange }
}

const photo = new File([new Uint8Array([0xff, 0xd8, 0xff])], "fridge.jpg", {
  type: "image/jpeg",
})

function choose(dialog: Element, file = photo) {
  const input = dialog.querySelector<HTMLInputElement>('input[type="file"]')!
  Object.defineProperty(input, "files", { value: [file], configurable: true })
  act(() => {
    input.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

function drawBox(
  dialog: Element,
  from: [number, number],
  to: [number, number]
) {
  const image = dialog.querySelector("img")!
  image.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 300, height: 400 }) as DOMRect
  const frame = image.parentElement!
  const fire = (type: string, [x, y]: [number, number]) =>
    act(() => {
      frame.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          clientX: x,
          clientY: y,
          pointerId: 1,
        })
      )
    })
  fire("pointerdown", from)
  fire("pointermove", to)
  fire("pointerup", to)
}

async function flush() {
  await act(async () => {
    await Promise.resolve()
  })
}

function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )!.set!.call(input, value)
    input.dispatchEvent(new Event("input", { bubbles: true }))
  })
  act(() => {
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
  })
}

describe("사진으로 가구 추가", () => {
  it("고른 사진과 그린 상자로 재고, 고친 값 그대로 추가한다", async () => {
    const measure = vi.fn(async () => ({
      widthCm: 55.8,
      depthCm: 51.5,
      heightCm: 107.8,
      floorFound: true,
    }))
    const app = setup(measure)
    expect(app.dialog().textContent).toContain("바닥이 같이 보이게")

    choose(app.dialog())
    expect(app.button("크기 재기")?.disabled).toBe(true)
    drawBox(app.dialog(), [30, 100], [270, 400])
    act(() => app.button("크기 재기")!.click())
    await flush()

    expect(measure).toHaveBeenCalledTimes(1)
    const [sent, box] = measure.mock.calls[0] as unknown as [File, number[]]
    expect(sent).toBe(photo)
    expect(box).toEqual([0.1, 0.25, 0.9, 1])
    expect(app.dialog().textContent).toContain("±10%")
    expect(app.dialog().textContent).toContain("사진 추정")
    expect(app.field("가로").value).toBe("56")
    expect(app.field("높이").value).toBe("108")

    type(app.field("가로"), "50")
    act(() => app.button("추가하기")!.click())

    expect(app.added).toHaveLength(1)
    expect(app.added[0]).toMatchObject({
      catalogId: "custom-box",
      name: "내 가구",
      category: "기타",
      size: { width: 0.5, depth: 0.52, height: 1.08 },
    })
    expect(app.openChange).toHaveBeenCalledWith(false)
  })

  it("사진 추정의 현재 가로와 깊이 및 입력 출처를 교환하고 다시 바꿀 수 있다", async () => {
    const app = setup(
      vi.fn(async () => ({
        widthCm: 83,
        depthCm: 68,
        heightCm: 100,
        floorFound: true,
      }))
    )
    choose(app.dialog())
    drawBox(app.dialog(), [30, 100], [270, 400])
    act(() => app.button("크기 재기")!.click())
    await flush()

    const swap = () => app.button("가로와 깊이 바꾸기")!
    expect(swap()).toBeDefined()
    const width = () => app.field("가로")
    const depth = () => app.field("깊이")
    const height = () => app.field("높이")
    const source = (input: HTMLInputElement) =>
      input.closest(".photo-size-fields > div")?.textContent
    expect([width().value, depth().value, height().value]).toEqual([
      "83",
      "68",
      "100",
    ])
    type(width(), "")
    expect(swap().disabled).toBe(true)
    type(width(), "80")
    type(height(), "98")
    expect(swap().disabled).toBe(false)

    act(() => swap().click())
    expect([width().value, depth().value, height().value]).toEqual([
      "68",
      "80",
      "98",
    ])
    expect(source(width())).toContain("사진 추정")
    expect(source(depth())).toContain("직접 입력")
    expect(source(height())).toContain("직접 입력")

    act(() => swap().click())
    expect([width().value, depth().value, height().value]).toEqual([
      "80",
      "68",
      "98",
    ])
    expect(source(width())).toContain("직접 입력")
    expect(source(depth())).toContain("사진 추정")

    act(() => swap().click())
    act(() => app.button("다시 재기")!.click())
    act(() => app.button("크기 재기")!.click())
    await flush()
    expect([width().value, depth().value, height().value]).toEqual([
      "83",
      "68",
      "100",
    ])

    act(() => swap().click())
    act(() => app.button("추가하기")!.click())
    expect(app.added[0].size).toEqual({ width: 0.68, depth: 0.83, height: 1 })
  })

  it("후면 카메라와 앨범은 각각 독립된 사진 입력을 연다", () => {
    const app = setup(vi.fn())
    const capture = app
      .dialog()
      .querySelector<HTMLInputElement>('input[capture="environment"]')
    const album = app
      .dialog()
      .querySelector<HTMLInputElement>('input[type="file"]:not([capture])')!
    expect(capture).not.toBeNull()
    const cameraClick = vi.spyOn(capture!, "click")
    const albumClick = vi.spyOn(album, "click")
    act(() => app.button("사진 찍기")!.click())
    expect(cameraClick).toHaveBeenCalledOnce()
    expect(albumClick).not.toHaveBeenCalled()
    act(() => app.button("사진 고르기")!.click())
    expect(albumClick).toHaveBeenCalledOnce()
  })

  it("측정 없이 입력한 가구가 방에 들어가지 않으면 수정할 수 있고 닫으면 집을 보존한다", () => {
    const measure = vi.fn()
    const app = setup(measure, undefined, false)
    choose(app.dialog())
    expect(app.button("종류와 치수 입력")?.disabled).toBe(true)
    drawBox(app.dialog(), [30, 100], [270, 400])
    act(() => app.button("종류와 치수 입력")!.click())
    expect(app.button("추가하기")?.disabled).toBe(true)
    type(app.field("가로"), "60")
    type(app.field("깊이"), "50")
    type(app.field("높이"), "70")
    act(() => app.button("추가하기")!.click())
    expect(app.dialog().textContent).toContain("빈 공간")
    expect(app.field("가로").value).toBe("60")
    expect(app.openChange).not.toHaveBeenCalled()
    act(() =>
      app
        .dialog()
        .querySelector<HTMLButtonElement>('[aria-label="닫기"]')!
        .click()
    )
    expect(app.added).toEqual([])
    expect(measure).not.toHaveBeenCalled()
  })

  it.each(["대체 외형", "자동 추천", "종류 변경", "취소"])(
    "사진 가구의 외형 비교 후 %s 동작을 처리한다",
    async (action) => {
      const app = setup(
        vi.fn(async () => ({
          widthCm: 65,
          depthCm: 65,
          heightCm: 80,
          floorFound: true,
        }))
      )
      const category = (name: string) => {
        act(() =>
          app
            .dialog()
            .querySelector<HTMLButtonElement>('[role="combobox"]')!
            .click()
        )
        const option = [
          ...document.querySelectorAll<HTMLElement>('[role="option"]'),
        ].find((entry) => entry.textContent?.trim() === name)
        act(() => option!.click())
      }

      choose(app.dialog())
      const image = app.dialog().querySelector("img")!
      Object.defineProperties(image, {
        naturalWidth: { value: 300 },
        naturalHeight: { value: 400 },
      })
      act(() => {
        image.dispatchEvent(new Event("load"))
      })
      drawBox(app.dialog(), [30, 100], [270, 400])
      act(() => app.button("크기 재기")!.click())
      await flush()
      category("의자")
      expect(
        app.dialog().querySelector('img[alt="사진에서 선택한 가구 영역"]')
      ).toBeTruthy()
      const options = app
        .dialog()
        .querySelectorAll<HTMLButtonElement>(
          '[role="group"][aria-label="가구 외형 후보"] button'
        )
      expect(options[0]?.getAttribute("aria-pressed")).toBe("true")
      expect(options[0]?.textContent).toContain("셸 체어")
      expect(options[1]?.textContent).toContain("샌드")
      act(() => options[1]!.click())
      expect(options[1]?.getAttribute("aria-pressed")).toBe("true")
      type(app.field("이름"), "우리 집 의자")

      if (action === "취소") {
        act(() =>
          app
            .dialog()
            .querySelector<HTMLButtonElement>('[aria-label="닫기"]')!
            .click()
        )
        expect(app.added).toEqual([])
        expect(app.openChange).toHaveBeenCalledWith(false)
        return
      }
      if (action === "종류 변경") category("소파")
      if (action === "자동 추천") act(() => options[0]!.click())
      act(() => app.button("추가하기")!.click())
      expect(app.added[0]).toMatchObject({
        catalogId: "custom-box",
        name: "우리 집 의자",
        category: action === "종류 변경" ? "소파" : "의자",
        size: { width: 0.65, depth: 0.65, height: 0.8 },
      })
      if (action === "대체 외형")
        expect(app.added[0]).toHaveProperty("modelCatalogId", "chair-sand")
      else expect(app.added[0]).not.toHaveProperty("modelCatalogId")
    }
  )

  it("너무 작은 상자로는 재지 않는다", () => {
    const measure = vi.fn()
    const app = setup(measure)
    choose(app.dialog())
    drawBox(app.dialog(), [30, 100], [32, 102])
    expect(app.button("크기 재기")?.disabled).toBe(true)
    expect(app.dialog().textContent).toContain("상자를 그려 주세요")
    expect(measure).not.toHaveBeenCalled()
  })

  it("측정 서버가 꺼져 있으면 안내하고 아무것도 추가하지 않는다", async () => {
    const measure = vi.fn(async () => {
      throw new PhotoMeasureError("offline", "측정 서버에 연결하지 못했어요.")
    })
    const app = setup(measure)
    choose(app.dialog())
    drawBox(app.dialog(), [30, 100], [270, 400])
    act(() => app.button("크기 재기")!.click())
    await flush()

    expect(app.dialog().textContent).toContain("측정 서버에 연결하지 못했어요.")
    expect(app.button("크기 재기")?.disabled).toBe(false)
    expect(app.button("추가하기")).toBeUndefined()
    expect(app.added).toEqual([])
    act(() => app.button("종류와 치수 입력")!.click())
    expect(app.button("가로와 깊이 바꾸기")).toBeUndefined()
    expect(app.field("가로").value).toBe("")
    type(app.field("가로"), "64")
    type(app.field("깊이"), "54")
    type(app.field("높이"), "86")
    expect(app.dialog().textContent).toContain("직접 입력")
    act(() => app.button("추가하기")!.click())
    expect(app.added[0].size).toEqual({
      width: 0.64,
      depth: 0.54,
      height: 0.86,
    })
    expect(measure).toHaveBeenCalledOnce()
  })

  it("바닥이 안 보였으면 높이가 덜 정확하다고 알린다", async () => {
    const app = setup(
      vi.fn(async () => ({
        widthCm: 100,
        depthCm: 75,
        heightCm: 80,
        floorFound: false,
      }))
    )
    choose(app.dialog())
    drawBox(app.dialog(), [0, 0], [300, 400])
    act(() => app.button("크기 재기")!.click())
    await flush()
    expect(app.dialog().textContent).toContain("높이가 덜 정확할 수 있어요")
  })

  it("측정을 기다리다 직접 입력하면 뒤늦은 결과가 보정값을 바꾸지 않는다", async () => {
    let finish!: (value: Awaited<ReturnType<typeof measurePhoto>>) => void
    const measure: typeof measurePhoto = () =>
      new Promise((resolve) => {
        finish = resolve
      })
    const app = setup(measure)
    choose(app.dialog())
    drawBox(app.dialog(), [30, 100], [270, 400])
    act(() => app.button("크기 재기")!.click())
    act(() => app.button("종류와 치수 입력")!.click())
    type(app.field("가로"), "45")
    await act(async () =>
      finish({ widthCm: 200, depthCm: 150, heightCm: 100, floorFound: true })
    )
    expect(app.field("가로").value).toBe("45")
    expect(app.field("깊이").value).toBe("")
    expect(app.button("추가하기")?.disabled).toBe(true)
    expect(app.added).toEqual([])
  })

  it("재는 중에 닫으면 요청을 취소하고 추가하지 않는다", async () => {
    let signal: AbortSignal | undefined
    const measure = vi.fn(
      (_photo: Blob, _box: unknown, options?: { signal?: AbortSignal }) => {
        signal = options?.signal
        return new Promise<never>(() => {})
      }
    )
    const app = setup(measure as unknown as typeof measurePhoto)
    choose(app.dialog())
    drawBox(app.dialog(), [30, 100], [270, 400])
    act(() => app.button("크기 재기")!.click())
    await flush()

    act(() =>
      app
        .dialog()
        .querySelector<HTMLButtonElement>('[aria-label="닫기"]')!
        .click()
    )
    expect(signal?.aborted).toBe(true)
    expect(app.added).toEqual([])
  })
})

it("lets the user choose among pixel detections and measures only the chosen object's box and category", async () => {
  const sofa: Candidate = {
    label: "소파",
    category: "소파",
    box: [0.02, 0.12, 0.51, 0.82],
  }
  const chair: Candidate = {
    label: "의자",
    category: "의자",
    box: [0.57, 0.22, 0.92, 0.84],
  }
  const detect = vi.fn(async () => [sofa, chair])
  const measure = vi.fn(async () => ({
    widthCm: 50,
    depthCm: 45,
    heightCm: 87,
    floorFound: true,
  }))
  const app = setup(measure, detect)
  choose(app.dialog())
  await flush()
  expect(detect).toHaveBeenCalledWith(photo, expect.anything())
  const chairChoice = app.button("2 의자")
  expect(chairChoice).toBeDefined()
  expect(
    app.dialog().querySelectorAll(".photo-candidate-outline")
  ).toHaveLength(2)
  act(() => chairChoice!.click())
  act(() => app.button("크기 재기")!.click())
  await flush()
  expect(measure).toHaveBeenCalledWith(photo, chair.box, expect.anything())
  const thumbnail = app
    .dialog()
    .querySelector(".photo-appearance-option[aria-pressed='true'] img")
    ?.getAttribute("src")
  act(() => app.button("추가하기")!.click())
  expect(app.added[0].category).toBe("의자")
  const { catalogItem } = makeFurnitureModel(
    app.added[0],
    { width: 4, depth: 4 },
    "3d"
  )
  expect(catalogItem?.id).toMatch(/^chair-/)
  expect(thumbnail).toBe(
    `${import.meta.env.BASE_URL}models/thumbnails/${catalogItem?.id}.webp`
  )
})

it("never replaces a manually drawn area with late detections or results for a replaced photo", async () => {
  const resolvers: ((rows: Candidate[]) => void)[] = []
  const detect = vi.fn(
    (_photo: File, _signal: AbortSignal) =>
      new Promise<Candidate[]>((resolve) => resolvers.push(resolve))
  )
  const measure = vi.fn(async () => ({
    widthCm: 45,
    depthCm: 51,
    heightCm: 90,
    floorFound: true,
  }))
  const app = setup(measure, detect)
  choose(app.dialog())
  await flush()
  const second = new File(["second"], "second.png", { type: "image/png" })
  choose(app.dialog(), second)
  await flush()
  expect(detect.mock.calls[0][1].aborted).toBe(true)
  const chair: Candidate = {
    label: "의자",
    category: "의자",
    box: [0, 0, 0.7, 0.6],
  }
  await act(async () => resolvers[0]([chair]))
  expect(app.button("1 의자")).toBeUndefined()
  drawBox(app.dialog(), [30, 40], [240, 360])
  await act(async () => resolvers[1]([chair]))
  expect(
    app.dialog().querySelectorAll(".photo-candidate-outline")
  ).toHaveLength(0)
  act(() => app.button("크기 재기")!.click())
  await flush()
  expect(measure).toHaveBeenCalledWith(
    second,
    [0.1, 0.1, 0.8, 0.9],
    expect.anything()
  )
})
it("keeps manual drawing available after offline detection and cancels an unfinished model when closed", async () => {
  const detect = vi.fn(
    async (_photo: File, _signal: AbortSignal): Promise<Candidate[]> => {
      throw Error("offline")
    }
  )
  const app = setup(vi.fn(), detect)
  choose(app.dialog())
  await flush()
  expect(app.dialog().textContent).toContain("직접 영역을 그려")
  drawBox(app.dialog(), [30, 40], [240, 360])
  expect(app.button("크기 재기")?.disabled).toBe(false)
  act(() =>
    app
      .dialog()
      .querySelector<HTMLButtonElement>('[aria-label="닫기"]')!
      .click()
  )
  await flush()
  expect(detect.mock.calls[0][1].aborted).toBe(true)
})

it.each([
  [false, "기타"],
  [true, "테이블"],
] as const)(
  "uses the category that belongs to the manually redrawn area (user choice: %s)",
  async (chooseCategory, expected) => {
    const detect = vi.fn(async (): Promise<Candidate[]> => [
      { label: "의자", category: "의자", box: [0.02, 0.12, 0.51, 0.82] },
    ])
    const measure = vi.fn(async () => ({
      widthCm: 50,
      depthCm: 45,
      heightCm: 87,
      floorFound: true,
    }))
    const app = setup(measure, detect)
    choose(app.dialog())
    await flush()
    act(() => app.button("1 의자")!.click())
    act(() => app.button("크기 재기")!.click())
    await flush()
    if (chooseCategory) {
      act(() =>
        app
          .dialog()
          .querySelector<HTMLButtonElement>('[role="combobox"]')!
          .click()
      )
      const table = Array.from(
        document.querySelectorAll<HTMLElement>('[role="option"]')
      ).find((option) => option.textContent?.trim() === "테이블")
      act(() => table!.click())
    }
    act(() => app.button("다시 재기")!.click())
    drawBox(app.dialog(), [172, 70], [290, 390])
    act(() => app.button("크기 재기")!.click())
    await flush()
    act(() => app.button("추가하기")!.click())
    expect(app.added[0].category).toBe(expected)
  }
)
