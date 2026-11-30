// @vitest-environment happy-dom
import { act, StrictMode, useState } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import {
  buildRoomModel,
  draftAreaPyeong,
  draftFromModel,
  type RoomDraft,
} from "../room-builder"
import { jpegFixture, pngFixture, webpFixture } from "../plan-image-fixtures"
import { PlanImport } from "./PlanImport"

const cleanups: (() => void)[] = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

// Browser file-read scheduling, decoding and drawing are controlled. Header validation and analysis stay real.
function setup(manualReads = false, divided = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
  const readers: ControlledReader[] = []
  class ControlledReader {
    result: ArrayBuffer | null = null
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    onabort: (() => void) | null = null
    file: Blob | null = null
    aborted = false
    constructor() {
      readers.push(this)
    }
    readAsArrayBuffer(file: Blob) {
      this.file = file
      if (!manualReads) void this.finish()
    }
    async finish() {
      const bytes = await this.file!.arrayBuffer()
      this.complete(bytes)
    }
    complete(bytes: ArrayBuffer) {
      this.result = bytes
      this.onload?.()
    }
    abort = vi.fn(() => {
      this.aborted = true
      this.onabort?.()
    })
  }
  vi.stubGlobal("FileReader", ControlledReader)
  const images: ControlledImage[] = []
  class ControlledImage {
    width = 200
    height = 200
    get naturalWidth() {
      return this.width
    }
    get naturalHeight() {
      return this.height
    }
    src = ""
    room = true
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    constructor() {
      images.push(this)
    }
  }
  vi.stubGlobal("Image", ControlledImage)
  const createUrl = vi
    .spyOn(URL, "createObjectURL")
    .mockImplementation(() => `blob:plan-${images.length}`)
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
  const sources = new WeakMap<HTMLCanvasElement, ControlledImage>()
  const readPixels = vi.fn(
    (
      canvas: HTMLCanvasElement,
      x: number,
      y: number,
      width: number,
      height: number
    ) => {
      const data = new Uint8ClampedArray(width * height * 4).fill(255)
      if (sources.get(canvas)?.room) {
        for (let row = 0; row < height; row++) {
          for (let col = 0; col < width; col++) {
            const px = x + col
            const py = y + row
            const inside = px >= 20 && px < 180 && py >= 20 && py < 180
            const wall =
              inside &&
              (px < 26 ||
                px >= 174 ||
                py < 26 ||
                py >= 174 ||
                (divided &&
                  ((px >= 114 && px < 120) || (py >= 114 && py < 120))))
            if (wall)
              data.fill(0, (row * width + col) * 4, (row * width + col) * 4 + 3)
          }
        }
      }
      return { data, width, height, colorSpace: "srgb" } as ImageData
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      return {
        setTransform() {},
        beginPath() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        fill() {},
        stroke() {},
        fillRect() {},
        strokeRect() {},
        fillText() {},
        drawImage: (source: ControlledImage | HTMLCanvasElement) => {
          const decoded =
            source instanceof ControlledImage ? source : sources.get(source)
          if (decoded) sources.set(this, decoded)
        },
        getImageData: (x: number, y: number, width: number, height: number) =>
          readPixels(this, x, y, width, height),
      } as unknown as CanvasRenderingContext2D
    }
  )
  const imported = vi.fn()
  const blank = vi.fn()
  const closed = vi.fn()
  function Harness() {
    const [open, setOpen] = useState(true)
    return open ? (
      <PlanImport
        initialArea={20}
        onImport={imported}
        onDrawBlank={blank}
        onClose={() => {
          closed()
          setOpen(false)
        }}
      />
    ) : null
  }
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  let mounted = true
  const unmount = () => {
    if (!mounted) return
    act(() => root.unmount())
    container.remove()
    mounted = false
  }
  cleanups.push(unmount)
  act(() =>
    root.render(
      <StrictMode>
        <Harness />
      </StrictMode>
    )
  )
  const button = (name: string) => {
    const found = [...document.querySelectorAll("button")].find(
      (node) =>
        node.textContent?.trim() === name ||
        node.getAttribute("aria-label") === name
    )
    expect(found, `button ${name}`).toBeDefined()
    return found!
  }
  const choose = (file?: File) => {
    const input =
      document.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, "files", {
      configurable: true,
      value: file ? [file] : [],
    })
    act(() => {
      input.dispatchEvent(new Event("change", { bubbles: true }))
    })
  }
  const flushMetadata = async () => {
    await act(async () => {})
  }
  const decode = async (index?: number, room = true) => {
    await flushMetadata()
    await act(async () => {
      const target = images[index ?? images.length - 1]
      expect(target, document.body.textContent ?? "decoder").toBeDefined()
      target.room = room
      target.onload?.()
    })
  }
  const analyze = async () => {
    await act(async () => {
      vi.advanceTimersByTime(30)
    })
  }
  return {
    images,
    readers,
    imported,
    blank,
    closed,
    revoke,
    createUrl,
    readPixels,
    button,
    choose,
    flushMetadata,
    decode,
    analyze,
    unmount,
    click: (name: string) => act(() => button(name).click()),
    text: () => document.body.textContent ?? "",
    search(value: string) {
      const input = document.querySelector<HTMLInputElement>(
        'input[type="search"]'
      )!
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value"
        )!.set!.call(input, value)
        input.dispatchEvent(new Event("input", { bubbles: true }))
      })
    },
    crop() {
      const canvas = document.querySelector("canvas")!
      vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: 200,
        bottom: 200,
        width: 200,
        height: 200,
        toJSON() {},
      })
      canvas.setPointerCapture = vi.fn()
      act(() => {
        canvas.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            pointerId: 1,
            clientX: 30,
            clientY: 30,
          })
        )
      })
      act(() => {
        canvas.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            pointerId: 1,
            clientX: 130,
            clientY: 130,
          })
        )
      })
      act(() => {
        canvas.dispatchEvent(
          new PointerEvent("pointerup", { bubbles: true, pointerId: 1 })
        )
      })
    },
    async valid() {
      choose(png())
      await decode()
      await analyze()
      expect(button("이 배치로 시작").disabled).toBe(false)
    },
    async failDecode(index?: number) {
      await flushMetadata()
      await act(async () => images[index ?? images.length - 1].onerror?.())
    },
    area(value: string) {
      const input = document.querySelector<HTMLInputElement>(
        'input[inputmode="decimal"]'
      )!
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value"
        )!.set!.call(input, value)
        input.dispatchEvent(new Event("input", { bubbles: true }))
      })
      act(() => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true })
        )
      })
    },
    drop(file: File) {
      const target = document.querySelector(".plan-import-drop")!
      const event = new Event("drop", { bubbles: true, cancelable: true })
      Object.defineProperty(event, "dataTransfer", { value: { files: [file] } })
      act(() => {
        target.dispatchEvent(event)
      })
    },
  }
}

const png = (name = "plan.png") =>
  new File([pngFixture()], name, { type: "image/png" })

describe("PlanImport file recovery with real SEED and analysis", () => {
  it("finds a published plan by address and uses its area only after preview confirmation", async () => {
    const ui = setup()
    ui.click("공개 도면 찾기")
    ui.search("없는 주소")
    expect(ui.text()).toContain("등록된 도면이 없어요")
    ui.search("대변로 43 59A")
    const result = "부산기장 웨이브리즈 59A형"
    expect(ui.button(result)).toBeDefined()
    expect(ui.text()).not.toContain("51.5837")
    ui.click(result)
    await ui.decode()
    await ui.analyze()
    expect(ui.imported).not.toHaveBeenCalled()
    expect(ui.text()).toContain("59.99㎡")
    expect(
      document.querySelector<HTMLInputElement>('input[inputmode="decimal"]')
        ?.value
    ).toBe("18.1")
    expect(document.querySelector('a[href*="15037046"]')).not.toBeNull()
    ui.click("이 배치로 시작")
    expect(ui.imported).toHaveBeenCalledOnce()
    expect(ui.imported.mock.calls[0][1]).toBeCloseTo(59.99 / 3.3058, 1)
  })

  it("opens the traced Galmae rooms on their source sides with an open kitchen, doors and windows after reopening", async () => {
    const ui = setup()
    ui.click("공개 도면 찾기")
    ui.click("구리갈매 6단지 74A형")
    await ui.decode()
    await ui.analyze()
    expect(ui.imported).not.toHaveBeenCalled()
    ui.click("이 배치로 시작")
    const draft: RoomDraft = ui.imported.mock.lastCall![0]
    expect(draft.rooms.map((r) => r.name)).toEqual(
      expect.arrayContaining([
        "거실",
        "주방/식당",
        "침실 1",
        "침실 2",
        "침실 3",
        "공용욕실",
        "부부욕실",
        "현관",
        "팬트리",
        "드레스룸",
      ])
    )
    const model = buildRoomModel(draft)
    const tiled = (room: typeof model) =>
      room.rooms
        .filter((r) => r.floorFinish === "stone")
        .map((r) => r.name)
        .sort()
    expect(tiled(model)).toEqual(["공용욕실", "부부욕실", "현관"])
    const kitchen = draft.rooms.find((r) => r.name === "주방/식당")!
    const lounge = draft.rooms.find((r) => r.name === "거실")!
    expect(kitchen.z + kitchen.depth).toBeCloseTo(lounge.z)
    // The API rejects even a sub-centimeter sliver outside the outline.
    expect(model.rooms.find((r) => r.name === "주방/식당")!.polygon[1]).toEqual(
      model.outline.find(([x, z]) => z === 0 && x > kitchen.x)
    )
    const midpoint = kitchen.x + kitchen.width / 2
    expect(
      model.walls.some(
        ({ a, b }) =>
          a[1] === lounge.z &&
          b[1] === lounge.z &&
          Math.min(a[0], b[0]) < midpoint &&
          Math.max(a[0], b[0]) > midpoint
      )
    ).toBe(false)
    expect(model.openings.filter((o) => o.type === "door").length).toBe(7)
    expect(model.openings.filter((o) => o.type === "window").length).toBe(4)
    expect(buildRoomModel(draftFromModel(model), model.openings)).toEqual(model)
    ui.click("좌우 반전")
    ui.click("상하 반전")
    ui.click("이 배치로 시작")
    const other = buildRoomModel(ui.imported.mock.lastCall![0])
    expect(tiled(other)).toEqual(tiled(model))
    const reflect = ([x, z]: number[]) => [
      Number((model.bounds.width - x).toFixed(2)),
      Number((model.bounds.depth - z).toFixed(2)),
    ]
    const paths = (m: typeof model, transform: (p: number[]) => number[]) =>
      m.rooms.map((r) => [
        r.name,
        r.polygon.map((p) => transform(p).join(",")).sort(),
      ])
    expect(paths(other, (p) => p)).toEqual(paths(model, reflect))
    const openings = (m: typeof model, transform: (p: number[]) => number[]) =>
      m.openings
        .map((o) => {
          const wall = m.walls.find((w) => w.id === o.wallId)!
          const length = Math.hypot(
            wall.b[0] - wall.a[0],
            wall.b[1] - wall.a[1]
          )
          return [
            o.type,
            ...[o.from, o.to]
              .map((d) =>
                transform(
                  wall.a.map((v, i) =>
                    Number((v + ((wall.b[i] - v) * d) / length).toFixed(2))
                  )
                ).join(",")
              )
              .sort(),
          ].join("|")
        })
        .sort()
    expect(openings(other, (p) => p)).toEqual(openings(model, reflect))
    for (const area of [5, 31, 100]) {
      ui.area(String(area))
      ui.click("다시 찾기")
      await ui.analyze()
      ui.click("이 배치로 시작")
      const resized: RoomDraft = ui.imported.mock.lastCall![0]
      expect(resized.rooms.map((r) => r.name)).toEqual(
        draft.rooms.map((r) => r.name)
      )
      expect(Math.abs(draftAreaPyeong(resized) - area)).toBeLessThan(0.5)
      expect(buildRoomModel(resized).openings, `${area}평`).toHaveLength(
        model.openings.length
      )
    }
  })

  it.each([
    {
      type: "46A",
      rooms: 9,
      tiles: ["욕실", "현관"],
      shaft: "욕실",
      corner: "nw",
      doors: 4,
      windows: 2,
    },
    {
      type: "55A",
      rooms: 11,
      tiles: ["공용욕실", "부부욕실", "현관"],
      shaft: "부부욕실",
      corner: "ne",
      doors: 6,
      windows: 5,
    },
  ])(
    "opens Jichuk $type with its own bedrooms, open kitchen, tiles and excluded bathroom shaft",
    async (sample) => {
      const ui = setup()
      ui.click("공개 도면 찾기")
      ui.click(`고양지축 A-1블록 신혼희망타운 ${sample.type}형`)
      await ui.decode()
      await ui.analyze()
      ui.click("이 배치로 시작")
      const draft: RoomDraft = ui.imported.mock.lastCall![0]
      expect(draft.rooms).toHaveLength(sample.rooms)
      const names = draft.rooms.map((r) => r.name)
      expect(names).toEqual(
        expect.arrayContaining([
          "거실",
          "주방/식당",
          "침실 1",
          "침실 2",
          "현관",
          "팬트리",
          "드레스룸",
          "복도",
        ])
      )
      expect(names.includes("알파룸")).toBe(sample.type === "55A")
      expect(
        draft.rooms
          .filter((r) => r.floorFinish === "stone")
          .map((r) => r.name)
          .sort()
      ).toEqual(sample.tiles)
      const kitchen = draft.rooms.find((r) => r.name === "주방/식당")!
      const living = draft.rooms.find((r) => r.name === "거실")!
      const center = kitchen.x + kitchen.width / 2
      const model = buildRoomModel(draft)
      expect(kitchen.z + kitchen.depth).toBeCloseTo(living.z)
      expect(
        model.walls.some(
          ({ a, b }) =>
            a[1] === living.z &&
            b[1] === living.z &&
            Math.min(a[0], b[0]) < center &&
            Math.max(a[0], b[0]) > center
        )
      ).toBe(false)
      expect(model.openings.filter((o) => o.type === "door")).toHaveLength(
        sample.doors
      )
      expect(model.openings.filter((o) => o.type === "window")).toHaveLength(
        sample.windows
      )
      const bath = draft.rooms.find((r) => r.name === sample.shaft)!
      expect(bath.notch?.corner).toBe(sample.corner)
      expect(buildRoomModel(draftFromModel(model), model.openings)).toEqual(
        model
      )
      for (const [button, horizontal, vertical] of [
        ["좌우 반전", true, false],
        ["상하 반전", true, true],
        ["좌우 반전", false, true],
      ] as const) {
        ui.click(button)
        ui.click("이 배치로 시작")
        const flipped = buildRoomModel(ui.imported.mock.lastCall![0])
        const expected = model.rooms
          .find((r) => r.name === sample.shaft)!
          .polygon.map(([x, z]) =>
            [
              horizontal ? +(model.bounds.width - x).toFixed(2) : x,
              vertical ? +(model.bounds.depth - z).toFixed(2) : z,
            ].join(",")
          )
          .sort()
        expect(
          flipped.rooms
            .find((r) => r.name === sample.shaft)!
            .polygon.map((p) => p.join(","))
            .sort()
        ).toEqual(expected)
        expect(flipped.openings).toHaveLength(model.openings.length)
      }
      for (const area of [5, 30, 100]) {
        ui.area(String(area))
        ui.click("다시 찾기")
        await ui.analyze()
        ui.click("이 배치로 시작")
        const resized: RoomDraft = ui.imported.mock.lastCall![0]
        expect(Math.abs(draftAreaPyeong(resized) - area)).toBeLessThan(0.7)
        expect(buildRoomModel(resized).openings).toHaveLength(
          model.openings.length
        )
      }
    }
  )

  it.each([
    [
      "인천가정 루원시티루에블리 49A형 (4층 이상)",
      ["침실 1", "침실 2"],
      ["공용욕실", "현관"],
      "대피공간",
    ],
    [
      "부산기장 웨이브리즈 55A형",
      [
        "침실 1",
        "침실 2",
        "침실 3",
        "팬트리",
        "다용도실",
        "드레스룸",
        "파우더룸",
      ],
      ["공용욕실", "다용도실", "부부욕실", "현관"],
      "기본형",
    ],
    [
      "부산기장 웨이브리즈 59A형",
      [
        "침실 1",
        "침실 2",
        "침실 3",
        "팬트리",
        "다용도실",
        "드레스룸",
        "파우더룸",
      ],
      ["공용욕실", "다용도실", "부부욕실", "현관"],
      "기본형",
    ],
    ["부산만덕5 e편한세상 금정산 39형", ["침실"], ["욕실", "현관"], "비확장형"],
    [
      "부산만덕5 e편한세상 금정산 51형",
      ["침실 1", "침실 2"],
      ["욕실", "현관"],
      "확장형",
    ],
  ] as const)(
    "imports and restores the named LH spaces of %s",
    async (name, bedrooms, tiles, scope) => {
      const ui = setup()
      ui.click("공개 도면 찾기")
      ui.click(name)
      await ui.decode()
      await ui.analyze()
      expect(ui.imported).not.toHaveBeenCalled()
      ui.click("이 배치로 시작")
      const draft: RoomDraft = ui.imported.mock.lastCall![0]
      const model = buildRoomModel(draft)
      const names = model.rooms.map((r) => r.name)
      expect(names).toEqual(
        expect.arrayContaining(["주방/식당", "거실", ...bedrooms, ...tiles])
      )
      expect(names).not.toContain("발코니")
      expect(ui.text()).toContain(scope)
      expect(
        model.rooms
          .filter((r) => r.floorFinish === "stone")
          .map((r) => r.name)
          .sort()
      ).toEqual(tiles)
      const kitchen = draft.rooms.find((r) => r.name === "주방/식당")!
      const living = draft.rooms.find((r) => r.name === "거실")!
      expect(kitchen.z + kitchen.depth).toBeCloseTo(living.z)
      const center =
        (Math.max(kitchen.x, living.x) +
          Math.min(kitchen.x + kitchen.width, living.x + living.width)) /
        2
      expect(
        model.walls.some(
          ({ a, b }) =>
            a[1] === living.z &&
            b[1] === living.z &&
            Math.min(a[0], b[0]) < center &&
            Math.max(a[0], b[0]) > center
        )
      ).toBe(false)
      expect(
        model.openings.filter((o) => o.type === "door").length
      ).toBeGreaterThanOrEqual(3)
      expect(
        model.openings.filter((o) => o.type === "window").length
      ).toBeGreaterThanOrEqual(2)
      expect(buildRoomModel(draftFromModel(model), model.openings)).toEqual(
        model
      )
      for (const flip of ["좌우 반전", "상하 반전", "좌우 반전"]) {
        ui.click(flip)
        ui.click("이 배치로 시작")
        const mirrored = buildRoomModel(ui.imported.mock.lastCall![0])
        expect(mirrored.rooms.map((r) => r.name)).toEqual(names)
        expect(mirrored.openings).toHaveLength(model.openings.length)
      }
      for (const area of [5, 30, 100]) {
        ui.area(String(area))
        ui.click("다시 찾기")
        await ui.analyze()
        ui.click("이 배치로 시작")
        const sized: RoomDraft = ui.imported.mock.lastCall![0]
        expect(Math.abs(draftAreaPyeong(sized) - area)).toBeLessThan(0.7)
        expect(buildRoomModel(sized).openings).toHaveLength(
          model.openings.length
        )
      }
    }
  )

  it("reads the chosen pixels for a Galmae crop or a separately uploaded file of the same name", async () => {
    const ui = setup()
    ui.click("공개 도면 찾기")
    ui.click("구리갈매 6단지 74A형")
    await ui.decode()
    await ui.analyze()
    ui.crop()
    ui.click("고른 영역에서 찾기")
    await ui.analyze()
    expect(ui.text()).not.toContain("원본과 대조한 공간")
    expect(ui.readPixels).toHaveBeenLastCalledWith(
      expect.anything(),
      30,
      30,
      100,
      100
    )
    ui.choose(png("구리갈매 6단지 74A형.png"))
    await ui.decode()
    await ui.analyze()
    ui.click("이 배치로 시작")
    expect(ui.imported.mock.lastCall![0].rooms).toHaveLength(1)
    expect(ui.imported.mock.lastCall![0].initialOpenings).toBeUndefined()
  })

  it("combines an apartment address with the exclusive area filter and restores all plans", () => {
    const ui = setup()
    ui.click("공개 도면 찾기")
    const input = document.querySelector<HTMLInputElement>(
      'input[type="search"]'
    )!
    for (const district of ["서구", "서해구"]) {
      ui.search(`인천시${district} 봉오재1로49`)
      expect(ui.text()).toContain("49A형 (4층 이상)")
      expect(ui.text()).toContain("49.99㎡")
      expect(ui.text()).toContain("인천광역시 서해구")
    }
    ui.search("경기고양시 오부자로99")
    expect(ui.text()).toContain("55.76㎡")
    expect(ui.text()).not.toContain("갈매")
    const area = document.querySelector<HTMLSelectElement>(
      'select[aria-label="전용면적"]'
    )!
    expect(area).not.toBeNull()
    act(() => {
      area.value = "large"
      area.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(ui.text()).toContain("등록된 도면이 없어요")
    ui.search("갈매중앙로25 74a")
    expect(ui.text()).toContain("74.95㎡")
    ui.search("서울시 갈매")
    ui.click("전체 도면 보기")
    expect(input.value).toBe("")
    expect(area.value).toBe("all")
    expect(ui.text()).toContain("55.76㎡")
    expect(ui.text()).toContain("74.95㎡")
    expect(ui.text()).toContain("51.5837㎡")
    expect(ui.imported).not.toHaveBeenCalled()
  })

  it("mirrors each detected room in both axes without changing its name or dimensions", async () => {
    const ui = setup(false, true)
    const selectPlan = async (name: string) => {
      ui.click("공개 도면 찾기")
      ui.click(name)
      await ui.decode()
      await ui.analyze()
    }
    await selectPlan("부산기장 웨이브리즈 59A형")
    ui.click("이 배치로 시작")
    const original: RoomDraft = ui.imported.mock.calls[0][0]
    expect(original.rooms.length).toBeGreaterThan(1)
    const width = Math.max(...original.rooms.map((room) => room.x + room.width))
    const depth = Math.max(...original.rooms.map((room) => room.z + room.depth))
    const apply = (horizontal: boolean, vertical: boolean) => {
      expect(ui.button("좌우 반전").getAttribute("aria-pressed")).toBe(
        String(horizontal)
      )
      expect(ui.button("상하 반전").getAttribute("aria-pressed")).toBe(
        String(vertical)
      )
      ui.click("이 배치로 시작")
      const result: RoomDraft = ui.imported.mock.lastCall![0]
      for (const [index, room] of result.rooms.entries()) {
        const base = original.rooms[index]
        expect(room).toMatchObject({
          id: base.id,
          name: base.name,
          width: base.width,
          depth: base.depth,
        })
        expect(room.x).toBeCloseTo(
          horizontal ? width - base.x - base.width : base.x
        )
        expect(room.z).toBeCloseTo(
          vertical ? depth - base.z - base.depth : base.z
        )
      }
    }
    ui.click("좌우 반전")
    apply(true, false)
    ui.click("상하 반전")
    apply(true, true)
    ui.click("좌우 반전")
    apply(false, true)
    ui.click("상하 반전")
    apply(false, false)
    ui.click("좌우 반전")
    await selectPlan("부산만덕5 e편한세상 금정산 51형")
    expect(ui.button("좌우 반전").getAttribute("aria-pressed")).toBe("false")
    expect(ui.button("상하 반전").getAttribute("aria-pressed")).toBe("false")
  })

  it("can leave public search and return to the same reviewed upload", async () => {
    const ui = setup()
    await ui.valid()
    ui.click("공개 도면 찾기")
    expect(document.querySelector('[role="dialog"] h2')?.textContent).toBe(
      "공개 도면 찾기"
    )
    expect(ui.text()).not.toContain("이 배치로 시작")
    ui.click("도면 미리보기로")
    expect(ui.button("이 배치로 시작").disabled).toBe(false)
    expect(ui.imported).not.toHaveBeenCalled()
  })

  it("recovers from a public image that failed to load using an uploaded plan", async () => {
    const ui = setup()
    ui.click("공개 도면 찾기")
    ui.click("부산만덕5 e편한세상 금정산 39형")
    await ui.failDecode()
    expect(ui.text()).toContain("이미지를 읽지 못했어요")
    expect(ui.imported).not.toHaveBeenCalled()
    await ui.valid()
    ui.click("이 배치로 시작")
    expect(ui.imported.mock.calls[0][1]).toBe(20)
  })

  it("does not draw or analyze unexpected oversized decoded dimensions", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.flushMetadata()
    ui.images[0].width = 4001
    ui.images[0].height = 4000
    await ui.decode()
    await ui.analyze()
    expect(ui.readPixels).not.toHaveBeenCalled()
    expect(document.querySelector("canvas")).toBeNull()
    expect(ui.text()).toContain("이미지를 읽지 못했어요")
    expect(ui.revoke).toHaveBeenCalledOnce()
  })
  it("cancels the previous header read even when the new file is immediately rejected", async () => {
    const ui = setup(true)
    ui.choose(png("old.png"))
    ui.choose(new File(["pdf"], "bad.pdf", { type: "application/pdf" }))
    expect(ui.readers[0].abort).toHaveBeenCalledOnce()
    await act(async () => {
      await ui.readers[0].finish()
    })
    expect(ui.images).toHaveLength(0)
    expect(ui.text()).toContain("PNG, JPG, WebP 이미지만")
  })
  it("ignores a resolved header when closing before its continuation", async () => {
    const ui = setup(true)
    ui.choose(png())
    act(() => {
      ui.readers[0].complete(pngFixture().buffer)
      ui.click("닫기")
    })
    await ui.flushMetadata()
    expect(ui.images).toHaveLength(0)
    expect(ui.closed).toHaveBeenCalledOnce()
  })
  it("ignores a resolved header when a newer file is selected before its continuation", async () => {
    const ui = setup(true)
    ui.choose(png("old.png"))
    act(() => {
      ui.readers[0].complete(pngFixture().buffer)
      ui.choose(png("new.png"))
    })
    await ui.flushMetadata()
    expect(ui.images).toHaveLength(0)
    await act(async () => {
      await ui.readers[1].finish()
    })
    await ui.decode()
    await ui.analyze()
    expect(ui.images).toHaveLength(1)
    expect(ui.button("이 배치로 시작").disabled).toBe(false)
  })
  it("aborts an unfinished header read on unmount without creating image URLs", async () => {
    const ui = setup(true)
    ui.choose(png())
    ui.unmount()
    await act(async () => {
      await ui.readers[0].finish()
    })
    expect(ui.readers[0].abort).toHaveBeenCalledOnce()
    expect(ui.createUrl).not.toHaveBeenCalled()
  })
  it("shows a safe file read error and can retry", async () => {
    const ui = setup(true)
    ui.choose(png())
    await act(async () => {
      ui.readers[0].onerror?.()
    })
    expect(ui.text()).toContain("파일을 읽지 못했어요")
    expect(ui.images).toHaveLength(0)
    ui.choose(png())
    await act(async () => {
      await ui.readers[1].finish()
    })
    await ui.decode()
    await ui.analyze()
    expect(ui.button("이 배치로 시작").disabled).toBe(false)
  })
  it("keeps an existing analysis running when a new header is invalid", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.decode()
    ui.choose(new File(["text"], "bad.png", { type: "image/png" }))
    await ui.flushMetadata()
    await ui.analyze()
    expect(ui.button("이 배치로 시작").disabled).toBe(false)
    expect(ui.images).toHaveLength(1)
  })
  it.each([
    ["large", pngFixture(4001, 4000), "1600만"],
    ["fake", new TextEncoder().encode("not a PNG"), "파일"],
    ["animated", pngFixture(200, 200, true), "정지 이미지"],
  ])(
    "rejects %s before allocating a decoder and keeps the valid draft",
    async (_label, bytes, message) => {
      const ui = setup()
      await ui.valid()
      ui.choose(
        new File([bytes as Uint8Array<ArrayBuffer>], "other.png", {
          type: "image/png",
        })
      )
      await ui.flushMetadata()
      expect(ui.images).toHaveLength(1)
      expect(ui.text()).toContain(message)
      expect(ui.button("이 배치로 시작").disabled).toBe(false)
    }
  )
  it.each(["image/png", "image/jpeg", "image/webp"])(
    "accepts %s at the declared 15MiB boundary",
    async (type) => {
      const ui = setup()
      const fixture =
        type === "image/png"
          ? pngFixture()
          : type === "image/jpeg"
            ? jpegFixture()
            : webpFixture()
      const file = new File([fixture], `plan.${type.split("/")[1]}`, { type })
      Object.defineProperty(file, "size", { value: 15 * 1024 * 1024 })
      ui.choose(file)
      await ui.decode()
      await ui.analyze()
      expect(ui.button("이 배치로 시작").disabled).toBe(false)
    }
  )
  it("ignores an already resolved image promise when a new file arrives before its continuation", async () => {
    const ui = setup()
    ui.choose(png("old.png"))
    await ui.flushMetadata()
    await act(async () => {
      ui.images[0].room = false
      ui.images[0].onload?.()
      ui.choose(png("new.png"))
    })
    expect(ui.readPixels).not.toHaveBeenCalled()
    await ui.decode(1)
    await ui.analyze()
    expect(ui.button("이 배치로 시작").disabled).toBe(false)
  })
  it("releases the image URL immediately when closing during decoding", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.flushMetadata()
    ui.click("닫기")
    expect(ui.revoke).toHaveBeenCalledOnce()
    expect(ui.images[0].src).toBe("")
    await ui.decode()
    await ui.analyze()
    expect(ui.readPixels).not.toHaveBeenCalled()
  })
  it("preserves a selected crop when rejecting another file", async () => {
    const ui = setup()
    await ui.valid()
    ui.crop()
    expect(ui.text()).toContain("고른 영역 100 × 100px")
    ui.choose(new File(["pdf"], "bad.pdf", { type: "application/pdf" }))
    expect(ui.text()).toContain("고른 영역 100 × 100px")
    expect(ui.button("고른 영역에서 찾기").disabled).toBe(false)
  })
  it("keeps the valid draft when the file picker is cancelled", async () => {
    const ui = setup()
    await ui.valid()
    ui.choose()
    ui.click("이 배치로 시작")
    expect(ui.imported).toHaveBeenCalledOnce()
    expect(ui.images).toHaveLength(1)
  })
  it.each(["type", "size"])(
    "preserves a valid result after rejecting invalid %s",
    async (invalid) => {
      const ui = setup()
      await ui.valid()
      const file =
        invalid === "type"
          ? new File(["pdf"], "bad.pdf", { type: "application/pdf" })
          : png()
      if (invalid === "size")
        Object.defineProperty(file, "size", { value: 15 * 1024 * 1024 + 1 })
      ui.choose(file)
      expect(ui.text()).toContain(
        invalid === "type" ? "PNG, JPG, WebP 이미지만" : "15MiB 이하"
      )
      expect(ui.button("이 배치로 시작").disabled).toBe(false)
      ui.click("이 배치로 시작")
      expect(ui.imported).toHaveBeenCalledOnce()
      expect(ui.images).toHaveLength(1)
    }
  )
  it("recovers after a decoding failure and releases decoded image URLs", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.failDecode()
    expect(ui.text()).toContain("이미지를 읽지 못했어요")
    expect(ui.button("도면 이미지 고르기").disabled).toBe(false)
    await ui.valid()
    ui.click("이 배치로 시작")
    expect(ui.imported).toHaveBeenCalledOnce()
    expect(ui.revoke).toHaveBeenCalledTimes(2)
  })
  it("shows retry and blank drawing after no rooms are found", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.decode(0, false)
    await ui.analyze()
    expect(ui.text()).toContain("방을 찾지 못했어요")
    expect(ui.button("이 배치로 시작").disabled).toBe(true)
    ui.click("다시 찾기")
    await ui.analyze()
    expect(ui.text()).toContain("방을 찾지 못했어요")
    ui.click("빈 집에서 그리기")
    expect(ui.blank).toHaveBeenCalledOnce()
    expect(ui.imported).not.toHaveBeenCalled()
  })
  it.each(["success", "failure"])(
    "ignores an older image %s after a newer dropped file",
    async (outcome) => {
      const ui = setup()
      ui.drop(png("old.png"))
      await ui.flushMetadata()
      ui.drop(png("new.png"))
      await ui.decode(1)
      await ui.analyze()
      expect(ui.button("이 배치로 시작").disabled).toBe(false)
      if (outcome === "success") {
        await ui.decode(0, false)
        await ui.analyze()
      } else await ui.failDecode(0)
      expect(ui.button("이 배치로 시작").disabled).toBe(false)
      expect(ui.text()).not.toContain("읽지 못했어요")
      expect(ui.text()).not.toContain("방을 찾지 못했어요")
    }
  )
  it("uses the latest committed area when decoding finishes", async () => {
    const ui = setup()
    ui.choose(png())
    ui.area("30")
    await ui.decode()
    await ui.analyze()
    ui.click("이 배치로 시작")
    const [draft, area] = ui.imported.mock.calls[0]
    expect(area).toBe(30)
    expect(draftAreaPyeong(draft)).toBeCloseTo(30, 0)
  })
  it("invalidates an analysis when area changes and retries with the latest area", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.decode()
    ui.area("30")
    await ui.analyze()
    expect(ui.button("이 배치로 시작").disabled).toBe(true)
    ui.click("다시 찾기")
    await ui.analyze()
    ui.click("이 배치로 시작")
    const [draft, area] = ui.imported.mock.calls[0]
    expect(area).toBe(30)
    expect(draftAreaPyeong(draft)).toBeCloseTo(30, 0)
  })
  it("turns a canvas read failure during analysis into a recoverable error", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.decode()
    ui.readPixels.mockImplementationOnce(() => {
      throw new Error("canvas read failed")
    })
    await ui.analyze()
    expect(ui.text()).toContain("이미지를 읽지 못했어요")
    ui.click("다시 찾기")
    await ui.analyze()
    expect(ui.button("이 배치로 시작").disabled).toBe(false)
  })
  it("cancels scheduled analysis when the dialog closes", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.decode()
    const reads = ui.readPixels.mock.calls.length
    ui.click("닫기")
    await ui.analyze()
    expect(ui.closed).toHaveBeenCalledOnce()
    expect(ui.readPixels).toHaveBeenCalledTimes(reads)
    expect(ui.imported).not.toHaveBeenCalled()
  })
  it("does not analyze an image that finishes decoding after unmount", async () => {
    const ui = setup()
    ui.choose(png())
    await ui.flushMetadata()
    ui.unmount()
    await ui.decode()
    await ui.analyze()
    expect(ui.readPixels).not.toHaveBeenCalled()
    expect(ui.revoke).toHaveBeenCalledOnce()
  })
})
