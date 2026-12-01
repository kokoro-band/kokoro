// @vitest-environment happy-dom
import {
  act,
  createRef,
  StrictMode,
  useImperativeHandle,
  useState,
} from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { ArrangeView } from "./ArrangeView"
import { SummaryView } from "./SummaryView"
import { useStudioController } from "../hooks/useStudioController"
import { sampleProject, catalog } from "../data"
import { buildRoomModel } from "../room-builder"
import { projectTotal, roomForFurniture } from "../house-navigation"
import { placementIssues } from "../placement-issues"
import type { Furniture, Project } from "../types"

// Only the WebGL scene boundary is replaced. UI, controller and persistence are real.
vi.mock("./SceneEditor", () => ({
  SceneEditor: ({ project }: { project: Project }) => (
    <div data-scene-items={project.furniture.map((item) => item.id).join(",")}>
      3D 경계
    </div>
  ),
}))
// 측정 서버(로컬 파이썬)만 고정값으로 바꿉니다.
vi.mock("../photo-measure", async (original) => ({
  ...(await original<typeof import("../photo-measure")>()),
  measurePhoto: vi.fn(async () => ({
    widthCm: 55.8,
    depthCm: 51.5,
    heightCm: 107.8,
    floorFound: true,
  })),
}))
const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function setup(overrides: Partial<Project> = {}, isMobile = false) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const project: Project = {
    ...sampleProject,
    dimensions: { width: 8, depth: 8, height: 2.4 },
    room: buildRoomModel({
      rooms: [{ id: "room", name: "거실", x: 0, z: 0, width: 8, depth: 8 }],
      wallHeight: 2.4,
    }),
    furniture: [],
    ...overrides,
  }
  localStorage.setItem("kokoro-remodel-project-v1", JSON.stringify(project))
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  const controller = createRef<ReturnType<typeof useStudioController>>()
  function Harness() {
    const studio = useStudioController()
    useImperativeHandle(controller, () => studio)
    const [roomIndex, setRoomIndex] = useState<number | null>(0)
    return (
      <>
        <ArrangeView
          studio={studio}
          roomIndex={roomIndex}
          isMobile={isMobile}
          onRoomChange={setRoomIndex}
          onOpenStructure={() => {}}
        />
        <section aria-label="검증 내역">
          <SummaryView
            project={studio.project}
            onEnterRoom={setRoomIndex}
            onStartArranging={() => studio.setLeftTab("furniture")}
            onOpenStructure={() => {}}
          />
        </section>
      </>
    )
  }
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(async () => {
    await act(async () => root.unmount())
    client.clear()
    container.remove()
  })
  await act(async () =>
    root.render(
      <StrictMode>
        <QueryClientProvider client={client}>
          <SnackbarProvider>
            <Harness />
          </SnackbarProvider>
        </QueryClientProvider>
      </StrictMode>
    )
  )
  function button(name: string) {
    const target = [
      ...document.querySelectorAll<HTMLButtonElement>(
        'button,[role="menuitem"]'
      ),
    ].find(
      (item) =>
        (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name
    )
    if (!target) throw new Error(`Missing button: ${name}`)
    return target
  }
  function input(name: string) {
    const target = [
      ...container.querySelectorAll<HTMLInputElement>("input"),
    ].find(
      (item) =>
        item.getAttribute("aria-label") === name ||
        document.getElementById(item.getAttribute("aria-labelledby") ?? "")
          ?.textContent === name
    )
    expect(target, `Input ${name} must be available`).toBeDefined()
    return target!
  }
  async function type(name: string, value: string) {
    const target = input(name)
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!.call(target, value)
      target.dispatchEvent(new Event("input", { bubbles: true }))
    })
  }
  async function click(name: string) {
    await act(async () => button(name).click())
  }
  async function key(target: Element, key: string) {
    await act(async () => {
      target.dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          code: key,
          bubbles: true,
          cancelable: true,
        })
      )
      target.dispatchEvent(
        new KeyboardEvent("keyup", { key, code: key, bubbles: true })
      )
    })
  }
  const catalogButtons = () => [
    ...container.querySelectorAll<HTMLButtonElement>(
      'button[aria-label$="에 놓기"]'
    ),
  ]
  return {
    container,
    button,
    input,
    type,
    click,
    key,
    catalogButtons,
    controller,
    summary: () => container.querySelector('[aria-label="검증 내역"]')!,
    saved: () =>
      JSON.parse(localStorage.getItem("kokoro-remodel-project-v1")!) as Project,
  }
}

describe("furniture search and real local workflow", () => {
  it.each([false, true])(
    "changes only the listed KALLAX color in place and restores it through history (mobile %s)",
    async (mobile) => {
      const white: Furniture = {
        id: "placed-kallax",
        catalogId: "ikea-70351886",
        name: "칼락스 4칸 선반 화이트",
        category: "수납",
        color: "#ECEBE5",
        x: 2,
        z: 3,
        rotation: 37,
        flipX: true,
        flipZ: true,
      }
      const similar: Furniture = {
        ...white,
        id: "other",
        catalogId: "storage-open",
        name: "다른 수납장",
        x: 5,
      }
      const black = {
        ...white,
        catalogId: "ikea-50351892",
        name: "칼락스 4칸 선반 블랙브라운",
        color: "#382D28",
      }
      const ui = await setup({ furniture: [white, similar] }, mobile)
      const select = async (item: Furniture) => {
        await act(async () => ui.controller.current!.selectFurniture(item.id))
        if (mobile) await ui.click(item.name + " 자세히")
      }
      await select(white)
      expect(ui.button("화이트").getAttribute("aria-pressed")).toBe("true")
      await ui.click("화이트")
      expect(ui.controller.current!.canUndo).toBe(false)
      await ui.click("블랙브라운")
      expect(ui.saved().furniture).toEqual([black, similar])
      expect(ui.controller.current!.selectedId).toBe(white.id)
      expect(ui.button("블랙브라운").getAttribute("aria-pressed")).toBe("true")
      const productInfo = ui.container.querySelector(".inspector-product-info")
      expect(productInfo?.textContent).toContain("503.518.92")
      expect(productInfo?.querySelector("a")?.getAttribute("href")).toContain(
        "black-brown-50351892"
      )
      expect(ui.summary().textContent).toContain("₩64,900")

      await act(async () => ui.controller.current!.undo())
      expect(ui.saved().furniture).toEqual([white, similar])
      expect(ui.button("화이트").getAttribute("aria-pressed")).toBe("true")
      await act(async () => ui.controller.current!.redo())
      expect(ui.saved().furniture).toEqual([black, similar])

      await ui.click("위치 잠금")
      expect(ui.button("화이트").disabled).toBe(true)
      await ui.click("화이트")
      await act(async () =>
        ui.controller.current!.changeSelectedKallaxColor(white.catalogId)
      )
      expect(ui.saved().furniture[0]).toEqual({ ...black, locked: true })
      await act(async () => ui.controller.current!.selectFurniture(similar.id))
      expect(() => ui.button("화이트")).toThrow("Missing button")
    }
  )

  it("lets a desktop user drag a catalogue card without adding anything until it is dropped", async () => {
    const ui = await setup()
    const card = ui.button("셸 체어 거실에 놓기")
    expect(card.getAttribute("draggable")).toBe("true")
    const transfer = new DataTransfer()
    const start = new Event("dragstart", { bubbles: true })
    Object.defineProperty(start, "dataTransfer", { value: transfer })
    await act(async () => {
      card.dispatchEvent(start)
    })
    expect(transfer.effectAllowed).toBe("copy")
    expect(transfer.getData(transfer.types[0])).toBe("chair-shell")
    expect(ui.saved().furniture).toHaveLength(0)
  })
  it("previews dimensions and the example price before placing anything and returns to the same search result", async () => {
    const ui = await setup()
    await ui.type("가구 검색", "클라우드")
    const open = ui.button("클라우드 소파 상세 보기")
    open.focus()
    await act(async () => open.click())
    const detail = ui.container.querySelector(
      '[aria-label="클라우드 소파 상세"]'
    )
    expect(detail?.textContent).toContain("차분한 패브릭 3인 소파")
    expect(detail?.textContent).toContain("가로220 cm")
    expect(detail?.textContent).toContain("깊이92 cm")
    expect(detail?.textContent).toContain("예제 가격₩890,000")
    expect(document.activeElement).toBe(ui.button("가구 목록으로"))
    expect(ui.saved().furniture).toHaveLength(0)
    await ui.click("가구 목록으로")
    expect(ui.input("가구 검색").value).toBe("클라우드")
    expect(document.activeElement).toBe(open)
    expect(ui.saved().furniture).toHaveLength(0)
    await ui.click("클라우드 소파 상세 보기")
    await ui.click("거실에 놓기")
    expect(ui.saved().furniture.map((item) => item.catalogId)).toEqual([
      "sofa-cloud",
    ])
  })

  it("finds a retail variant by article, shows the published dimensions and keeps its ID when placed", async () => {
    const ui = await setup()
    await ui.type("가구 검색", "703.518.87")
    expect(ui.catalogButtons()).toHaveLength(0)
    for (const query of ["KALLAX 화이트", "70351886", "703.518.86"]) {
      await ui.type("가구 검색", query)
      expect(ui.catalogButtons()).toHaveLength(1)
    }
    await ui.click("칼락스 4칸 선반 화이트 상세 보기")
    const detail = ui.container.querySelector(
      '[aria-label="칼락스 4칸 선반 화이트 상세"]'
    )!
    expect(detail.textContent).toContain("가로76.5 cm")
    expect(detail.textContent).toContain("깊이39 cm")
    expect(detail.textContent).toContain("높이76.5 cm")
    expect(detail.textContent).toContain("703.518.86")
    expect(detail.textContent).toContain("2026-11-30")
    expect(detail.textContent).toContain("₩64,900")
    expect(detail.querySelector('a[href*="ikea.com/kr/ko/p/"]')).not.toBeNull()
    expect(
      detail.querySelector('a[href="https://store.ohou.se/goods/2275205"]')
    ).not.toBeNull()
    await ui.click("가구 목록으로")
    expect(ui.saved().furniture).toHaveLength(0)
    await ui.type("가구 검색", "50351892")
    await ui.click("칼락스 4칸 선반 블랙브라운 거실에 놓기")
    expect(ui.saved().furniture.map((item) => item.catalogId)).toEqual([
      "ikea-50351892",
    ])
    const sources = ui.container.querySelector(
      '.inspector-form [aria-label="상품 출처"]'
    )
    expect(sources?.textContent).toContain("503.518.92")
  })

  it("opens the POÄNG manufacturer article, cancels and places the matching saved chair", async () => {
    const ui = await setup()
    for (const term of ["192.407.88", "포엥", "POÄNG", "POANG"]) {
      await ui.type("가구 검색", term)
      expect(ui.catalogButtons()).toHaveLength(1)
    }
    await ui.click("포엥 암체어 라이트베이지 상세 보기")
    const detail = ui.container.querySelector(
      '[aria-label="포엥 암체어 라이트베이지 상세"]'
    )!
    for (const value of [
      "가로68 cm",
      "깊이83 cm",
      "높이100 cm",
      "₩99,900",
      "192.407.88",
    ]) {
      expect(detail.textContent).toContain(value)
    }
    expect(detail.querySelector('a[href$="s19240788/"]')).not.toBeNull()
    expect(
      detail.querySelector('a[href="https://store.ohou.se/goods/2022158"]')
    ).not.toBeNull()
    await ui.click("가구 목록으로")
    expect(ui.saved().furniture).toHaveLength(0)
    await ui.type("가구 검색", "19240788")
    await ui.click("포엥 암체어 라이트베이지 거실에 놓기")
    expect(ui.saved().furniture.map((item) => item.catalogId)).toEqual([
      "ikea-19240788",
    ])
  })

  it("compares matching furniture by price and clears the search without losing the category", async () => {
    const ui = await setup()
    await ui.click("의자")
    const chairs = catalog.filter((item) => item.category === "의자")
    const count = () =>
      ui.container.querySelector('[aria-label="가구 검색 결과"]')?.textContent
    expect(count()).toBe(`가구 ${chairs.length}개`)
    const sort = ui.container.querySelector<HTMLSelectElement>(
      'select[aria-label="가구 정렬"]'
    )!
    await act(async () => {
      sort.value = "price-asc"
      sort.dispatchEvent(new Event("change", { bubbles: true }))
    })
    expect(
      ui.catalogButtons().map((button) => button.getAttribute("aria-label"))
    ).toEqual(
      [...chairs]
        .sort((a, b) => a.price - b.price)
        .map((item) => `${item.name} 거실에 놓기`)
    )
    await ui.type("가구 검색", "셸")
    expect(count()).toBe("가구 1개")
    await ui.click("검색어 지우기")
    expect(document.activeElement).toBe(ui.input("가구 검색"))
    expect(ui.input("가구 검색").value).toBe("")
    expect(count()).toBe(`가구 ${chairs.length}개`)
    expect(sort.value).toBe("price-asc")
    expect(ui.button("의자").getAttribute("aria-selected")).toBe("true")
    expect(ui.saved().furniture).toEqual([])
  })

  it("uses a catalog preview for each category and returns to all without clearing the search", async () => {
    const ui = await setup()
    const categories = [...new Set(catalog.map((item) => item.category))]
    for (const category of categories) {
      const image = ui.button(category).querySelector("img")
      expect(image, category).not.toBeNull()
      const choices = catalog.filter((item) => item.category === category)
      expect(
        choices.some((item) =>
          image!.getAttribute("src")?.endsWith(`/${item.id}.webp`)
        )
      ).toBe(true)
    }
    await ui.click("의자")
    expect(ui.button("의자").getAttribute("aria-selected")).toBe("true")
    await ui.type("가구 검색", "셸")
    await ui.click("전체 보기")
    expect(ui.button("전체 보기").getAttribute("aria-selected")).toBe("true")
    expect(ui.input("가구 검색").value).toBe("셸")
    expect(ui.catalogButtons()).toHaveLength(1)
    await ui.click("셸 체어 거실에 놓기")
    expect(ui.saved().furniture[0].catalogId).toBe("chair-shell")
  })

  it("returns to all categories with Home after a keyboard selection", async () => {
    const ui = await setup()
    await ui.click("의자")
    await act(async () => ui.button("의자").focus())
    await ui.key(ui.button("의자"), "Home")
    expect(ui.button("전체 보기").getAttribute("aria-selected")).toBe("true")
    expect(document.activeElement).toBe(ui.button("전체 보기"))
    expect(ui.catalogButtons()).toHaveLength(catalog.length)
  })

  it("shows model thumbnails in the catalog, selected furniture and summary, and falls back when an image fails", async () => {
    const ui = await setup()
    const row = ui.button("셸 체어 거실에 놓기").closest("li")!
    const thumbnailPath = `${import.meta.env.BASE_URL}models/thumbnails/chair-shell.webp`
    const thumbnail = row.querySelector<HTMLImageElement>("img")
    expect(thumbnail?.getAttribute("src")).toBe(thumbnailPath)
    await act(async () => thumbnail!.dispatchEvent(new Event("error")))
    expect(row.querySelector("img")).toBeNull()
    expect(row.querySelector(".furniture-thumb svg")).not.toBeNull()

    await ui.click("셸 체어 거실에 놓기")
    expect(
      ui.container.querySelector(".inspector-identity img")?.getAttribute("src")
    ).toBe(thumbnailPath)
    expect(ui.summary().querySelector("img")?.getAttribute("src")).toBe(
      thumbnailPath
    )
  })

  it("searches by name and category and treats blank input as all results", async () => {
    const ui = await setup()
    expect(ui.catalogButtons()).toHaveLength(catalog.length)
    await ui.type("가구 검색", "  셸  ")
    expect(ui.catalogButtons().map((item) => item.textContent)).toEqual([
      expect.stringContaining("셸 체어"),
    ])
    await ui.type("가구 검색", "의자")
    expect(ui.catalogButtons()).toHaveLength(
      catalog.filter((item) => item.category === "의자").length
    )
    await ui.type("가구 검색", "  ")
    expect(ui.catalogButtons()).toHaveLength(catalog.length)
    expect(ui.saved().furniture).toEqual([])
  })

  it("finds a sofa by both material and category without knowing its model name", async () => {
    const ui = await setup()
    await ui.type("가구 검색", "소파 패브릭")
    const matches = ui
      .catalogButtons()
      .map((item) => item.getAttribute("aria-label"))
    expect(matches).toContain("클라우드 소파 거실에 놓기")
    expect(matches).not.toContain("모스 소파 거실에 놓기")
    expect(matches).not.toContain("샌드 체어 거실에 놓기")
  })

  it.each([
    ["침대", "bed-linen"],
    ["수납", "storage-open"],
  ] as const)(
    "browses %s with dimensions and places the selected item",
    async (category, catalogId) => {
      const ui = await setup()
      await ui.click(category)
      const items = catalog.filter((item) => item.category === category)
      expect(ui.catalogButtons()).toHaveLength(items.length)
      const item = items.find((item) => item.id === catalogId)!
      await ui.type("가구 검색", item.name)
      const [button] = ui.catalogButtons()
      expect(button.closest("li")?.textContent).toContain(
        `${item.width} × ${item.depth} m`
      )
      const image = button.closest("li")!.querySelector("img")!
      await act(async () => image.dispatchEvent(new Event("error")))
      expect(
        button.closest("li")?.querySelector(".furniture-thumb svg")
      ).not.toBeNull()
      await act(async () => button.click())
      expect(ui.saved().furniture[0]).toMatchObject({ catalogId, category })
    }
  )

  it("combines category and query and recovers from empty results", async () => {
    const ui = await setup()
    await ui.type("가구 검색", "소파")
    await ui.click("의자")
    expect(ui.catalogButtons()).toHaveLength(0)
    expect(ui.container.textContent).toContain("조건에 맞는 가구가 없어요")
    await ui.click("필터 초기화")
    expect(ui.input("가구 검색").value).toBe("")
    expect(ui.catalogButtons()).toHaveLength(catalog.length)
  })

  it("keeps the mobile catalogue open when a sofa cannot fit and closes it after placing a smaller chair", async () => {
    const room = {
      id: "room",
      name: "작은 방",
      x: 0,
      z: 0,
      width: 1.4,
      depth: 1.4,
    }
    const ui = await setup(
      { room: buildRoomModel({ rooms: [room], wallHeight: 2.4 }) },
      true
    )
    await ui.click("가구 놓기")
    await ui.click("클라우드 소파 상세 보기")
    await ui.click("작은 방에 놓기")
    expect(ui.saved().furniture).toHaveLength(0)
    expect(ui.controller.current!.notice?.tone).toBe("critical")
    await ui.click("가구 목록으로")
    await ui.click("셸 체어 작은 방에 놓기")
    expect(ui.saved().furniture.map((item) => item.catalogId)).toEqual([
      "chair-shell",
    ])
    expect(ui.container.querySelector('[aria-label="가구 목록"]')).toBeNull()
  })

  it("normalizes decomposed Korean search and leaves the current category active", async () => {
    const ui = await setup()
    await ui.click("의자")
    await ui.type("가구 검색", "셸".normalize("NFD"))
    expect(ui.catalogButtons()).toHaveLength(1)
    await ui.type("가구 검색", "")
    expect(ui.catalogButtons()).toHaveLength(
      catalog.filter((item) => item.category === "의자").length
    )
    expect(ui.button("의자").getAttribute("aria-selected")).toBe("true")
  })

  it("adds the search result, selects it and saves edits while rejecting invalid input", async () => {
    const ui = await setup()
    await ui.type("가구 검색", "셸")
    await ui.click("셸 체어 거실에 놓기")
    expect(ui.saved().furniture).toHaveLength(1)
    expect(
      ui.container.querySelector(".inspector-identity")?.textContent
    ).toContain("셸 체어")
    const originalX = ui.saved().furniture[0].x
    await ui.type("가로", "abc")
    await ui.key(ui.input("가로"), "Enter")
    expect(ui.saved().furniture[0].x).toBe(originalX)
    await ui.type("가로", "2.0")
    await ui.key(ui.input("가로"), "Enter")
    expect(ui.saved().furniture[0].x).toBe(2)
    expect(ui.summary().textContent).toContain("₩185,000")
    expect(ui.summary().textContent).toContain("가구 1개")
  })

  it("places consecutive catalog additions on free floor instead of stacking them", async () => {
    const ui = await setup()
    await ui.click("클라우드 소파 거실에 놓기")
    await ui.click("셸 체어 거실에 놓기")
    const [sofa, chair] = ui.saved().furniture
    expect([chair.x, chair.z]).not.toEqual([sofa.x, sofa.z])
    expect(ui.container.textContent).not.toContain("다른 가구와 겹쳐 있어요")
  })

  it("labels positions as positions and shows the product size in the summary", async () => {
    const ui = await setup()
    await ui.click("클라우드 소파 거실에 놓기")
    const [sofa] = ui.saved().furniture
    await ui.click("배치한 가구 1")
    const list = ui.container.querySelector(`[data-furniture-id="${sofa.id}"]`)
    expect(list?.textContent).toContain(
      `위치 가로 ${sofa.x.toFixed(1)} m · 세로 ${sofa.z.toFixed(1)} m · 0°`
    )
    expect(ui.summary().textContent).toContain("소파 · 2.2 × 0.92 m")
  })

  it("commits keyboard rotation and restores it with one undo", async () => {
    const ui = await setup()
    await ui.click("셸 체어 거실에 놓기")
    const slider = ui.container.querySelector('[role="slider"]')!
    await ui.key(slider, "ArrowRight")
    expect(ui.saved().furniture[0].rotation).toBe(15)
    await act(async () => ui.controller.current!.undo())
    expect(ui.saved().furniture).toHaveLength(1)
    expect(ui.saved().furniture[0].rotation).toBe(0)
    await act(async () => ui.controller.current!.redo())
    expect(ui.saved().furniture[0].rotation).toBe(15)
  })

  it("updates fixed example totals after deletion and recovers from the empty state", async () => {
    const ui = await setup()
    await ui.click("셸 체어 거실에 놓기")
    await ui.click("가구 추가")
    await ui.click("올리브 화분 거실에 놓기")
    expect(ui.summary().textContent).toContain("₩253,000")
    expect(ui.summary().textContent).toContain("가구 2개")
    await ui.click("가구 빼기")
    expect(ui.saved().furniture).toHaveLength(1)
    expect(ui.summary().textContent).toContain("₩185,000")
    await ui.click("배치한 가구 1")
    const placed = ui.container.querySelector<HTMLButtonElement>(
      "[data-furniture-id]"
    )!
    await act(async () => placed.click())
    expect(placed.getAttribute("aria-pressed")).toBe("true")
    await ui.click("가구 빼기")
    expect(ui.saved().furniture).toEqual([])
    expect(ui.summary().textContent).toContain("아직 놓은 가구가 없어요")
    await ui.click("가구 놓으러 가기")
    expect(ui.catalogButtons()).toHaveLength(catalog.length)
  })

  it("does not delete furniture while typing in the search field", async () => {
    const ui = await setup()
    await ui.click("셸 체어 거실에 놓기")
    await ui.click("가구 추가")
    const before = ui.saved().furniture
    await ui.key(ui.input("가구 검색"), "Delete")
    await ui.type("가구 검색", "123")
    expect(ui.saved().furniture).toEqual(before)
  })
})

describe("moving furniture between rooms", () => {
  const twoRooms = (bedroomWidth = 4.8, bedroomDepth = 6.9) => ({
    dimensions: { width: 4.8 + bedroomWidth, depth: 6.9, height: 2.4 },
    room: buildRoomModel({
      rooms: [
        { id: "a", name: "거실", x: 0, z: 0, width: 4.8, depth: 6.9 },
        {
          id: "b",
          name: "침실",
          x: 4.8,
          z: 0,
          width: bedroomWidth,
          depth: bedroomDepth,
        },
      ],
      wallHeight: 2.4,
    }),
  })
  const chair: Furniture = {
    id: "chair-1",
    catalogId: "chair-shell",
    name: "셸 체어",
    category: "의자",
    x: 2,
    z: 3,
    rotation: 90,
    color: "#000000",
  }

  it.each([false, true])(
    "mirrors independently, undoes and copies a locked-orientation-safe piece (mobile %s)",
    async (mobile) => {
      const original = { ...chair, rotation: 90, variantId: "forest" }
      const ui = await setup({ furniture: [original] }, mobile)
      await act(async () => ui.controller.current!.selectFurniture(original.id))
      if (mobile) await ui.click("셸 체어 자세히")
      expect(ui.button("좌우 반전").getAttribute("aria-pressed")).toBe("false")
      await ui.click("좌우 반전")
      await ui.click("앞뒤 반전")
      expect(ui.saved().furniture[0]).toMatchObject({
        ...original,
        flipX: true,
        flipZ: true,
      })
      await act(async () => ui.controller.current!.undo())
      expect(ui.button("앞뒤 반전").getAttribute("aria-pressed")).toBe("false")
      expect(ui.button("좌우 반전").getAttribute("aria-pressed")).toBe("true")
      await act(async () => ui.controller.current!.redo())
      await ui.click("위치 잠금")
      expect(ui.button("좌우 반전").disabled).toBe(true)
      expect(ui.button("앞뒤 반전").disabled).toBe(true)
      await act(async () => ui.controller.current!.duplicateSelected())
      const copy = ui.saved().furniture.find((item) => item.id !== original.id)!
      expect(copy).toMatchObject({
        catalogId: original.catalogId,
        color: original.color,
        variantId: "forest",
        rotation: 90,
        flipX: true,
        flipZ: true,
      })
      expect(copy.locked).toBeFalsy()
      const reopened = await setup(ui.saved(), mobile)
      expect(
        reopened.controller.current!.project.furniture.find(
          (item) => item.id === original.id
        )
      ).toMatchObject({ locked: true, flipX: true, flipZ: true })
    }
  )

  it.each([false, true])(
    "keeps a locked chair fixed until explicitly unlocked, including after reload (mobile %s)",
    async (mobile) => {
      const locked = { ...chair, locked: true, variantId: "forest" }
      const ui = await setup({ ...twoRooms(), furniture: [locked] }, mobile)
      await act(async () => ui.controller.current!.selectFurniture(chair.id))
      await act(async () => {
        ui.controller.current!.updateSelected({ rotation: 15 })
      })
      expect(ui.controller.current!.selected?.rotation).toBe(locked.rotation)
      await act(async () => {
        const studio = ui.controller.current!
        studio.moveFurniture(chair.id, 1.3, 2.3)
        studio.placeFurniture(chair.id, { x: 1, z: 2, rotation: 0 })
        studio.moveSelectedToRoom(studio.project.room!.rooms[1])
        studio.deleteSelected()
      })
      expect(ui.controller.current!.selectedId).toBe(chair.id)
      expect(ui.saved().furniture).toEqual([locked])
      expect(ui.controller.current!.canUndo).toBe(false)
      if (mobile) await ui.click("셸 체어 자세히")
      await ui.click("위치 잠금 해제")
      await act(async () => {
        ui.controller.current!.updateSelected({ rotation: 15 })
      })
      expect(ui.saved().furniture).toEqual([
        { ...locked, locked: false, rotation: 15 },
      ])
      await ui.click("위치 잠금")
      const reopened = await setup(ui.saved(), mobile)
      await act(async () =>
        reopened.controller.current!.selectFurniture(chair.id)
      )
      expect(reopened.controller.current!.selected).toEqual({
        ...locked,
        rotation: 15,
      })
    }
  )

  it.each([false, true])(
    "duplicates a selected piece in its own room and can undo the copy (mobile %s)",
    async (mobile) => {
      const ui = await setup({ ...twoRooms(), furniture: [chair] }, mobile)
      await act(async () => ui.controller.current!.selectFurniture(chair.id))
      await ui.click("가구 복사")
      const [original, copy] = ui.saved().furniture
      expect(original).toEqual(chair)
      expect(copy).toMatchObject({
        catalogId: chair.catalogId,
        name: chair.name,
        rotation: chair.rotation,
        color: chair.color,
      })
      expect(copy.id).not.toBe(original.id)
      expect([copy.x, copy.z]).not.toEqual([original.x, original.z])
      expect(copy.x).toBeLessThan(4.8)
      expect(placementIssues(ui.saved())).toEqual([])
      expect(ui.controller.current!.selectedId).toBe(copy.id)
      await act(async () => ui.controller.current!.undo())
      expect(ui.saved().furniture).toEqual([chair])
      await act(async () => ui.controller.current!.redo())
      expect(ui.saved().furniture).toEqual([chair, copy])
      await ui.click(mobile ? "방 이동" : "다른 방으로 옮기기")
      await ui.click("침실")
      const [still, moved] = ui.saved().furniture
      expect(still).toEqual(chair)
      expect(moved.id).toBe(copy.id)
      expect(moved.x).toBeGreaterThan(4.8)
    }
  )

  it("keeps the original locked and makes independent editable copies", async () => {
    const source = { ...chair, locked: true, variantId: "forest" }
    const ui = await setup({ ...twoRooms(), furniture: [source] })
    await act(async () => ui.controller.current!.selectFurniture(source.id))
    await ui.click("가구 복사")
    const copy = ui.saved().furniture[1]
    expect(copy.locked).toBeFalsy()
    expect(copy.variantId).toBe(source.variantId)
    await act(async () => ui.controller.current!.deleteSelected())
    expect(ui.saved().furniture).toEqual([source])
    await act(async () => ui.controller.current!.selectFurniture(source.id))
    await ui.click("배열 배치")
    await ui.click("배열 적용")
    expect(ui.saved().furniture).toHaveLength(3)
    expect(
      ui
        .saved()
        .furniture.slice(1)
        .every((item) => !item.locked && item.variantId === source.variantId)
    ).toBe(true)
    await act(async () => ui.controller.current!.undo())
    expect(ui.saved().furniture).toEqual([source])
  })

  it("arrays copies with a gap from the rotated edges and records one undo step", async () => {
    const source = { ...chair, rotation: 45 }
    const ui = await setup({ ...twoRooms(), furniture: [source] })
    await act(async () => ui.controller.current!.selectFurniture(source.id))
    await ui.click("배열 배치")
    await ui.type("가구 사이 여백 (cm)", "12")
    await ui.click("배열 적용")
    const pieces = ui.saved().furniture
    expect(pieces).toHaveLength(3)
    expect(new Set(pieces.map((item) => item.id)).size).toBe(3)
    const spacing = 0.65 * Math.SQRT2 + 0.12
    for (const [index, item] of pieces.entries()) {
      expect(item.x).toBeCloseTo(source.x + spacing * index)
      expect({ ...item, id: source.id, x: source.x }).toEqual(source)
    }
    expect(placementIssues(ui.saved())).toEqual([])
    await act(async () => ui.controller.current!.undo())
    expect(ui.saved().furniture).toEqual([source])
    expect(ui.controller.current!.canUndo).toBe(false)
    await act(async () => ui.controller.current!.redo())
    expect(ui.saved().furniture).toEqual(pieces)
  })

  it("reveals the fourth chair and selects only that copy without renaming it", async () => {
    const ui = await setup({ furniture: [chair] })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    await ui.click("배열 배치")
    await ui.type("추가할 개수", "3")
    await ui.click("배열 적용")
    const pieces = ui.saved().furniture
    expect(pieces).toHaveLength(4)
    await ui.click("선택 해제")
    const shortcuts = ui.container.querySelector('[aria-label="편집할 가구"]')!
    const labels = () =>
      Array.from(shortcuts.querySelectorAll("button[aria-label]"), (button) =>
        button.getAttribute("aria-label")
      )
    expect(labels()).toEqual([
      "셸 체어 1번 편집",
      "셸 체어 2번 편집",
      "셸 체어 3번 편집",
    ])
    await ui.click("가구 4개 모두 보기")
    expect(ui.button("셸 체어 4번 편집").textContent).toContain("4번")
    await ui.click("접기")
    expect(labels()).toHaveLength(3)
    await ui.click("가구 4개 모두 보기")
    await ui.click("셸 체어 4번 편집")
    expect(ui.controller.current!.selectedId).toBe(pieces[3].id)
    expect(ui.saved().furniture).toEqual(pieces)
    expect(pieces.every((item) => item.name === chair.name)).toBe(true)
  })

  it("keeps unnumbered shortcuts when the only matching name is in another room", async () => {
    const ui = await setup({
      ...twoRooms(),
      furniture: [chair, { ...chair, id: "other-room", x: 6 }],
    })
    const shortcuts = ui.container.querySelector('[aria-label="편집할 가구"]')!
    expect([...shortcuts.querySelectorAll("button")]).toEqual([
      ui.button("셸 체어 편집"),
    ])
    expect(shortcuts.textContent).toBe("셸 체어")
  })

  it("cancels without saving or partially placing copies against a wall or other furniture", async () => {
    const obstacle = { ...chair, id: "second", x: 3.7 }
    const before = [chair, obstacle]
    const ui = await setup({ ...twoRooms(), furniture: before })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    await ui.click("배열 배치")
    await ui.click("배열 적용")
    expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain(
      "놓을 수 없어요"
    )
    expect(ui.saved().furniture).toEqual(before)
    expect(ui.controller.current!.canUndo).toBe(false)
    await ui.click("배열 취소")
    expect(
      ui.container.querySelector('[aria-label="가구 사이 여백 (cm)"]')
    ).toBeNull()
    expect(ui.saved().furniture).toEqual(before)
    expect(ui.controller.current!.selectedId).toBe(chair.id)
  })

  it("keeps the original selection when only the neighboring room has space", async () => {
    const home = twoRooms(0.8, 0.8)
    const source = { ...chair, x: 5.2, z: 0.4 }
    const ui = await setup({ ...home, furniture: [source] })
    await act(async () => ui.controller.current!.selectFurniture(source.id))
    await ui.click("가구 복사")
    expect(ui.controller.current!.notice?.text).toContain(
      "복사할 자리가 없어요"
    )
    expect(ui.controller.current!.selectedId).toBe(source.id)
    expect(ui.controller.current!.canUndo).toBe(false)
    expect(ui.saved().furniture).toEqual([source])
  })

  it("leaves a project at the 200-piece limit untouched", async () => {
    const full = Array.from({ length: 200 }, (_, i) => ({
      ...chair,
      id: `chair-${i}`,
    }))
    const ui = await setup({ ...twoRooms(), furniture: full })
    await act(async () => ui.controller.current!.selectFurniture(full[0].id))
    await ui.click("가구 복사")
    expect(ui.controller.current!.notice?.text).toContain("최대 200개")
    expect(ui.saved().furniture).toEqual(full)
    expect(ui.controller.current!.canUndo).toBe(false)
  })

  it("moves one original chair between floors and undoes and redoes both sides together", async () => {
    const { room } = twoRooms()
    const source = {
      ...chair,
      rotation: 90,
      color: "#aabbcc",
      variantId: "test-walnut",
    }
    const ui = await setup({
      room,
      furniture: [source],
      floors: [
        { id: "ground", name: "1층", height: 2.4, elevation: 0 },
        {
          id: "up",
          name: "2층",
          height: 2.4,
          elevation: 2.4,
          room,
          furniture: [],
        },
      ],
    })
    await act(async () => ui.controller.current!.selectFurniture(source.id))
    const estimate = () =>
      ui.container.querySelector('[aria-label="집 전체 가구 견적"]')
        ?.textContent
    const cost = estimate()
    expect(cost).toContain("1개")
    expect(cost).toContain(
      new Intl.NumberFormat("ko-KR").format(
        catalog.find((entry) => entry.id === source.catalogId)!.price
      )
    )
    await ui.click("다른 방으로 옮기기")
    await ui.click("2층 침실")
    expect(estimate()).toBe(cost)
    const upper = ui.saved().floors![1].furniture!
    expect(ui.saved().furniture).toEqual([])
    expect(upper).toHaveLength(1)
    expect(upper[0]).toMatchObject({
      id: source.id,
      color: source.color,
      rotation: 90,
      variantId: source.variantId,
    })
    expect(ui.controller.current!.selected?.id).toBe(source.id)
    expect(ui.controller.current!.activeFloorId).toBe("up")
    await act(async () => {
      ui.controller.current!.undo()
    })
    expect(ui.saved().furniture).toEqual([source])
    expect(ui.saved().floors![1].furniture).toEqual([])
    await act(async () => {
      ui.controller.current!.redo()
    })
    expect(ui.saved().furniture).toEqual([])
    expect(ui.saved().floors![1].furniture).toEqual(upper)
  })

  function copyTarget() {
    const item = document.querySelector<HTMLButtonElement>(
      '[aria-label="복사할 방"] [role="menuitem"]'
    )
    expect(item?.textContent).toBe("침실")
    return item!
  }

  it("copies a selected chair to another room in a single undoable edit", async () => {
    const ui = await setup({ ...twoRooms(), furniture: [chair] })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    const before = ui.saved()
    const trigger = ui.button("다른 방에 복사")
    trigger.focus()
    await ui.key(trigger, "ArrowDown")
    await ui.key(copyTarget(), "Escape")
    expect(ui.saved()).toEqual(before)
    expect(ui.controller.current!.canUndo).toBe(false)
    await ui.click("다른 방에 복사")
    await act(async () => copyTarget().click())
    const after = ui.saved()
    expect(after.furniture).toHaveLength(2)
    const [original, copy] = after.furniture
    expect(original).toEqual(chair)
    expect(copy.id).not.toBe(chair.id)
    expect({ ...copy, id: original.id, x: original.x, z: original.z }).toEqual(
      original
    )
    expect(roomForFurniture(after.room!.rooms, copy)).toBe(1)
    expect(projectTotal(after)).toBe(projectTotal(before) * 2)
    expect(ui.controller.current!.selectedId).toBe(copy.id)
    await act(async () => ui.controller.current!.undo())
    expect(ui.saved().furniture).toEqual([chair])
    expect(ui.controller.current!.canUndo).toBe(false)
    await act(async () => ui.controller.current!.redo())
    expect(ui.saved().furniture).toEqual(after.furniture)
  })

  it("copies the measured size of a locked original and keeps the mobile destination accessible", async () => {
    const source = {
      ...chair,
      catalogId: "custom-box",
      locked: true,
      size: { width: 0.67, depth: 0.58, height: 0.9 },
    }
    const ui = await setup({ ...twoRooms(), furniture: [source] }, true)
    await act(async () => ui.controller.current!.selectFurniture(source.id))
    await ui.click("선택한 가구")
    await ui.click("다른 방에 복사")
    const target = copyTarget()
    expect(target.closest(".mobile-sheet")).not.toBeNull()
    expect(target.closest('[aria-hidden="true"]')).toBeNull()
    await act(async () => copyTarget().click())
    const [original, copy] = ui.saved().furniture
    expect(original).toEqual(source)
    expect(copy).toMatchObject({
      catalogId: source.catalogId,
      size: source.size,
      rotation: source.rotation,
      color: source.color,
    })
    expect(copy.id).not.toBe(source.id)
    expect(copy.locked).toBeFalsy()
  })

  it("only offers destinations on the active floor when upstairs has the same room names", async () => {
    const house = twoRooms()
    const ui = await setup({
      ...house,
      furniture: [chair],
      activeFloorId: "ground",
      floors: [
        { id: "ground", name: "1층", elevation: 0, height: 2.4 },
        {
          id: "up",
          name: "2층",
          elevation: 2.4,
          height: 2.4,
          room: house.room,
          furniture: [],
        },
      ],
    })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    await ui.click("다른 방에 복사")
    const targets = Array.from(
      document.querySelectorAll('[aria-label="복사할 방"] [role="menuitem"]'),
      (el) => el.textContent
    )
    expect(targets).toEqual(["1층 침실"])
  })

  it("retains the original selection, estimate and history when the target cannot fit a copy", async () => {
    const sofa = { ...chair, catalogId: "sofa-cloud" }
    const ui = await setup({ ...twoRooms(1, 1), furniture: [sofa] })
    await act(async () => ui.controller.current!.selectFurniture(sofa.id))
    const before = ui.saved()
    await ui.click("다른 방에 복사")
    await act(async () => copyTarget().click())
    expect(ui.saved()).toEqual(before)
    expect(ui.controller.current!.selectedId).toBe(sofa.id)
    expect(ui.controller.current!.canUndo).toBe(false)
    expect(ui.controller.current!.notice?.text).toContain("침실")
  })

  it("moves the selected furniture into another room keeping its identity", async () => {
    const ui = await setup({ ...twoRooms(), furniture: [chair] })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    expect(
      ui
        .button("다른 방으로 옮기기")
        .closest('section[aria-label="가구가 있는 방"]')
    ).not.toBeNull()
    await ui.click("다른 방으로 옮기기")
    await ui.click("침실")
    const [moved] = ui.saved().furniture
    expect(moved).toMatchObject({ id: chair.id, rotation: 90 })
    expect(moved.x).toBeGreaterThan(4.8)
    expect(
      ui.container.querySelector(".inspector-identity")?.textContent
    ).toContain("셸 체어")
    expect(ui.controller.current!.notice?.text).toBe(
      "셸 체어를 침실로 옮겼어요."
    )
  })

  it("dismisses the destination menu before Escape deselects the furniture", async () => {
    const ui = await setup({ ...twoRooms(), furniture: [chair] })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    const trigger = ui.button("다른 방으로 옮기기")
    trigger.focus()
    await ui.click("다른 방으로 옮기기")
    expect(trigger.getAttribute("aria-expanded")).toBe("true")

    await ui.key(trigger, "Escape")
    expect(ui.controller.current!.selectedId).toBe(chair.id)
    expect(trigger.getAttribute("aria-expanded")).toBe("false")
    expect(ui.saved().furniture).toEqual([chair])
    expect(ui.controller.current!.canUndo).toBe(false)

    await ui.key(trigger, "Escape")
    expect(ui.controller.current!.selectedId).toBeNull()
  })

  it("moves the selected furniture using the mobile quick tools with the keyboard", async () => {
    const ui = await setup({ ...twoRooms(), furniture: [chair] }, true)
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    const trigger = ui.button("방 이동")
    expect(
      trigger.closest('[aria-label="선택한 가구 빠른 도구"]')
    ).not.toBeNull()
    trigger.focus()
    await ui.key(trigger, "ArrowDown")
    const destination = ui.button("침실")
    expect(destination.getAttribute("role")).toBe("menuitem")
    await vi.waitFor(() => expect(document.activeElement).toBe(destination))
    await ui.key(destination, "Enter")
    expect(ui.saved().furniture[0].x).toBeGreaterThan(4.8)
    expect(ui.controller.current!.selectedId).toBe(chair.id)
  })

  it("exposes destination rooms to assistive technology inside the mobile sheet", async () => {
    const ui = await setup({ ...twoRooms(), furniture: [chair] }, true)
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    await ui.click("선택한 가구")
    await ui.click("다른 방으로 옮기기")
    const destination = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((item) => item.textContent?.trim() === "침실")
    expect(destination, "침실 menu item").toBeDefined()
    expect(destination!.closest('[aria-hidden="true"]')).toBeNull()
    expect(destination!.closest(".mobile-sheet")).not.toBeNull()
  })

  it("keeps the layout when the destination has no room for it", async () => {
    const sofa: Furniture = { ...chair, id: "sofa-1", catalogId: "sofa-cloud" }
    const ui = await setup({ ...twoRooms(1, 1), furniture: [sofa] })
    await act(async () => ui.controller.current!.selectFurniture(sofa.id))
    await ui.click("다른 방으로 옮기기")
    await ui.click("침실")
    expect(ui.saved().furniture).toEqual([sofa])
    expect(ui.controller.current!.notice?.text).toBe(
      "침실에는 이 가구를 놓을 자리가 없어요."
    )
  })
})

describe("사진으로 가구 추가", () => {
  it("allows the three measured sides to be corrected together after placement", async () => {
    const chair = {
      ...sampleProject.furniture[0],
      id: "photo",
      catalogId: "custom-box",
      name: "내 의자",
      category: "의자" as const,
      x: 2,
      z: 2,
      rotation: 0,
      size: { width: 0.6, depth: 0.55, height: 0.9 },
    }
    const obstacle = { ...sampleProject.furniture[1], id: "next", x: 3.5, z: 2 }
    const ui = await setup({ furniture: [chair, obstacle] })
    await act(async () => ui.controller.current!.selectFurniture(chair.id))
    const field = async (label: string, value: string) => {
      await ui.type(label, value)
      await ui.key(ui.input(label), "Enter")
    }
    await ui.click("치수와 외형 수정")
    await field("가구 가로", "80")
    await ui.click("취소")
    expect(ui.saved().furniture).toEqual([chair, obstacle])
    await ui.click("치수와 외형 수정")
    await ui.type("가구 가로", "0")
    expect(ui.button("변경 적용").disabled).toBe(true)
    await ui.type("가구 가로", "500")
    expect(ui.button("변경 적용").disabled).toBe(false)
    await ui.click("변경 적용")
    expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain(
      "방을 벗어나요"
    )
    expect(ui.controller.current!.canUndo).toBe(false)
    expect(ui.saved().furniture).toEqual([chair, obstacle])
    await field("가구 가로", "240")
    await ui.click("변경 적용")
    expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain(
      "다른 가구"
    )
    expect(ui.controller.current!.canUndo).toBe(false)
    await field("가구 가로", "75")
    await field("가구 깊이", "66")
    await field("가구 높이", "250")
    await ui.click("변경 적용")
    expect(ui.container.querySelector('[role="alert"]')?.textContent).toContain(
      "천장"
    )
    expect(ui.controller.current!.canUndo).toBe(false)
    await field("가구 높이", "100")
    await ui.click("변경 적용")
    const updated = { ...chair, size: { width: 0.75, depth: 0.66, height: 1 } }
    expect(ui.saved().furniture).toEqual([updated, obstacle])
    await act(async () => ui.controller.current!.undo())
    expect(ui.saved().furniture).toEqual([chair, obstacle])
    expect(ui.controller.current!.canUndo).toBe(false)
    await act(async () => ui.controller.current!.redo())
    expect(ui.saved().furniture).toEqual([updated, obstacle])
    await ui.click("위치 잠금")
    expect(() => ui.button("치수와 외형 수정")).toThrow()
    await act(async () => ui.controller.current!.selectFurniture(obstacle.id))
    expect(() => ui.button("치수와 외형 수정")).toThrow()
  })

  it("changes and restores the appearance of a placed photo chair without reopening its photo", async () => {
    const photo: Furniture = {
      id: "photo-chair",
      catalogId: "custom-box",
      name: "내 의자",
      category: "의자",
      color: "#554422",
      x: 2,
      z: 2,
      rotation: 30,
      size: { width: 0.65, depth: 0.65, height: 0.8 },
    }
    const ui = await setup({ furniture: [photo] })
    await act(async () => ui.controller.current!.selectFurniture(photo.id))
    const beforeEstimate = ui.summary().textContent
    const apply = async () => ui.click("변경 적용")
    const open = async () => ui.click("치수와 외형 수정")

    await open()
    await ui.click("샌드 체어")
    await ui.click("취소")
    expect(ui.saved().furniture).toEqual([photo])
    expect(ui.controller.current!.canUndo).toBe(false)

    await open()
    await ui.click("샌드 체어")
    await apply()
    expect(ui.saved().furniture).toEqual([
      { ...photo, modelCatalogId: "chair-sand" },
    ])
    expect(ui.summary().textContent).toBe(beforeEstimate)
    expect(ui.controller.current!.selectedId).toBe(photo.id)
    await act(async () => ui.controller.current!.undo())
    expect(ui.saved().furniture).toEqual([photo])
    await act(async () => ui.controller.current!.redo())

    await open()
    expect(ui.button("샌드 체어").getAttribute("aria-pressed")).toBe("true")
    await ui.click("자동 추천 사용")
    await apply()
    expect(ui.saved().furniture).toEqual([photo])
  })

  async function measureFurniture(ui: Awaited<ReturnType<typeof setup>>) {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:photo")
    const releasePreview = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {})
    await ui.click("사진으로 추가")
    const dialog = document.querySelector(".photo-furniture-dialog")!
    const file = dialog.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(file, "files", {
      value: [
        new File([new Uint8Array([0xff, 0xd8])], "fridge.jpg", {
          type: "image/jpeg",
        }),
      ],
      configurable: true,
    })
    await act(async () =>
      file.dispatchEvent(new Event("change", { bubbles: true }))
    )
    const image = dialog.querySelector("img")!
    image.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 300, height: 400 }) as DOMRect
    for (const [type, x, y] of [
      ["pointerdown", 30, 100],
      ["pointermove", 270, 400],
      ["pointerup", 270, 400],
    ] as const)
      await act(async () =>
        image.parentElement!.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            clientX: x,
            clientY: y,
            pointerId: 1,
          })
        )
      )
    await ui.click("크기 재기")
    return { dialog, releasePreview }
  }

  async function editField(input: HTMLInputElement, value: string) {
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!.call(input, value)
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await act(async () =>
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
    )
  }

  it("방에 들어가지 않으면 사진과 보정값과 모바일 검색을 유지하고 다시 놓는다", async () => {
    const ui = await setup(
      {
        room: buildRoomModel({
          rooms: [{ id: "room", name: "거실", x: 0, z: 0, width: 2, depth: 2 }],
          wallHeight: 2.4,
        }),
      },
      true
    )
    await ui.click("가구 놓기")
    await ui.click("의자")
    const search = document.querySelector<HTMLInputElement>(
      'input[type="search"]'
    )!
    await editField(search, "셸")
    const { dialog, releasePreview } = await measureFurniture(ui)
    const width = dialog.querySelector<HTMLInputElement>(
      ".photo-size-fields input"
    )!
    await editField(width, "300")
    await ui.click("추가하기")
    expect(ui.saved().furniture).toHaveLength(0)
    expect(
      document.querySelector(".photo-furniture-dialog .photo-size-fields input")
    ).toBe(width)
    expect(dialog.textContent).toContain("가구를 놓지 못했어요.")
    expect(width.value).toBe("300")
    expect(releasePreview).not.toHaveBeenCalled()
    expect(document.querySelector('input[type="search"]')).toBe(search)
    expect(search.value).toBe("셸")
    expect(ui.controller.current!.category).toBe("의자")

    await editField(width, "68")
    await ui.click("추가하기")
    expect(ui.saved().furniture).toHaveLength(1)
    expect(ui.saved().furniture[0].size?.width).toBe(0.68)
    expect(
      document.querySelector(".photo-furniture-dialog .photo-size-fields")
    ).toBeNull()
  })

  it("측정한 크기의 가구를 방 안 빈 자리에 놓고 저장한다", async () => {
    const ui = await setup()
    await measureFurniture(ui)
    await ui.click("추가하기")

    const placed = ui.saved().furniture
    expect(placed).toHaveLength(1)
    expect(placed[0]).toMatchObject({
      catalogId: "custom-box",
      category: "기타",
      size: { width: 0.56, depth: 0.52, height: 1.08 },
    })
    expect(placementIssues(ui.saved())).toEqual([])
    expect(ui.container.textContent).toContain("내 가구")
  })
})

it("starts dragging a finish without applying it to the selected room", async () => {
  const ui = await setup()
  await ui.click("마감재")
  const walnut = ui.button("월넛 마루")
  expect(walnut.getAttribute("draggable")).toBe("true")
  const transfer = new DataTransfer()
  const start = new Event("dragstart", { bubbles: true })
  Object.defineProperty(start, "dataTransfer", { value: transfer })
  await act(async () => {
    walnut.dispatchEvent(start)
  })
  expect(transfer.effectAllowed).toBe("copy")
  expect(transfer.getData(transfer.types[0])).toBe("walnut")
  expect(ui.saved().room?.rooms[0].floorFinish).toBeUndefined()
})

it("방 마감을 즉시 적용하고 가구와 섞인 실행 취소와 다시 실행을 저장한다", async () => {
  const ui = await setup()
  await ui.click("마감재")
  await ui.click("월넛 마루")
  expect(ui.saved().room?.rooms[0]).toHaveProperty("floorFinish", "walnut")
  await act(async () => ui.controller.current!.addFurniture("chair-shell"))
  await act(async () => ui.controller.current!.undo())
  expect(ui.saved().furniture).toHaveLength(0)
  expect(ui.saved().room?.rooms[0]).toHaveProperty("floorFinish", "walnut")
  await act(async () => ui.controller.current!.undo())
  expect(ui.saved().room?.rooms[0]).not.toHaveProperty("floorFinish", "walnut")
  await act(async () => ui.controller.current!.redo())
  expect(ui.saved().room?.rooms[0]).toHaveProperty("floorFinish", "walnut")
  expect(ui.summary().textContent).toContain("월넛 마루")
})

it("최근 도면에서 마감만 가져오고 다층 원본과 현재 가구는 그대로 보존한다", async () => {
  const ui = await setup()
  await act(async () => ui.controller.current!.addFurniture("chair-shell"))
  const current = ui.saved()
  expect(current.furniture).toHaveLength(1)
  const key = "kokoro-project-v2:original"
  localStorage.setItem("kokoro-active-local-project-v1", "original")
  const source = {
    id: "original",
    name: "우리집 마감",
    room: {
      ...current.room,
      rooms: current.room!.rooms.map((r) => ({
        ...r,
        finish: { floor: "walnut-plank" },
      })),
    },
    furniture: [],
    floors: [{ id: "floor-1" }],
  }
  const multi = JSON.stringify({
    ...source,
    floors: [...source.floors, { id: "floor-2" }],
  })
  localStorage.setItem(key, multi)
  await ui.click("집 전체로 돌아가기")
  await ui.click("마감재")
  await ui.click("최근 도면의 마감 가져오기")
  expect(ui.controller.current!.notice?.text).toContain("여러 층")
  expect(localStorage.getItem(key)).toBe(multi)
  expect(ui.saved()).toEqual(current)
  const other = structuredClone(source)
  other.room.rooms[0].name = "다른 방"
  localStorage.setItem(key, JSON.stringify(other))
  await ui.click("최근 도면의 마감 가져오기")
  expect(ui.controller.current!.notice?.text).toContain("방 이름과 모양")
  expect(ui.saved()).toEqual(current)
  localStorage.setItem(key, JSON.stringify(source))
  await ui.click("최근 도면의 마감 가져오기")
  expect(ui.saved().room!.rooms[0]).toMatchObject({
    finish: { floor: "walnut-plank" },
  })
  expect(ui.saved().furniture).toEqual(current.furniture)
  expect(ui.summary().textContent).toContain("강마루 월넛")
  await act(async () => ui.controller.current!.undo())
  expect(ui.saved().room).toEqual(current.room)
  await act(async () => ui.controller.current!.redo())
  expect(ui.saved().room!.rooms[0]).toHaveProperty(
    "finish.floor",
    "walnut-plank"
  )
  expect(localStorage.getItem(key)).toBe(JSON.stringify(source))
})

it("selected room, current floor and every floor receive distinct finishes in one undoable guest save", async () => {
  const plan = buildRoomModel({
    wallHeight: 2.4,
    rooms: [
      { id: "a", name: "거실", x: 0, z: 0, width: 3, depth: 2 },
      { id: "b", name: "침실", x: 3, z: 0, width: 3, depth: 2 },
    ],
  })
  const upper = structuredClone(plan)
  upper.rooms[0].finish = { floor: "walnut-plank" }
  upper.rooms[1].finish = {}
  const item = structuredClone(sampleProject.furniture[0])
  const ui = await setup({
    room: plan,
    furniture: [],
    floors: [
      { id: "ground", name: "1층", elevation: 0, height: 2.4 },
      {
        id: "up",
        name: "2층",
        elevation: 2.4,
        height: 2.4,
        room: upper,
        furniture: [item],
      },
      { id: "empty", name: "다락", elevation: 4.8, height: 2.4, furniture: [] },
    ],
  })
  await ui.click("마감재")
  const select = ui.container.querySelector<HTMLSelectElement>(
    'select[aria-label="마감 적용 범위"]'
  )
  expect(select?.value).toBe("room")
  const choose = async (value: string) =>
    act(async () => {
      select!.value = value
      select!.dispatchEvent(new Event("change", { bubbles: true }))
    })
  await ui.click("월넛 마루")
  expect(ui.saved().room!.rooms.map((r) => r.floorFinish)).toEqual([
    "walnut",
    undefined,
  ])
  await choose("floor")
  await ui.click("샌드 타일")
  const before = ui.saved()
  expect(before.room!.rooms.map((r) => r.floorFinish)).toEqual([
    "stone",
    "stone",
  ])
  expect(before.floors![1].room!.rooms[0].finish).toEqual({
    floor: "walnut-plank",
  })
  await choose("house")
  expect(
    ui.container.querySelector('button[aria-label="강마루 월넛 ㎡당 ₩92,000"]')
  ).not.toBeNull()
  await ui.click("세이지 페인트")
  const all = ui.saved()
  expect(all.room!.rooms.map((r) => r.wallFinish)).toEqual(["sage", "sage"])
  expect(all.floors![1].room!.rooms.map((r) => r.wallFinish)).toEqual([
    "sage",
    "sage",
  ])
  expect(all.floors![1].furniture).toEqual([item])
  expect(all.floors![2]).toEqual(before.floors![2])
  await act(async () => ui.controller.current!.undo())
  expect(ui.saved().room).toEqual(before.room)
  expect(ui.saved().floors).toEqual(before.floors)
  await act(async () => ui.controller.current!.redo())
  expect(ui.saved().room).toEqual(all.room)
  expect(ui.saved().floors).toEqual(all.floors)
  expect(
    ui.container.querySelector('[aria-label="집 전체 마감재 견적"]')
  ).not.toBeNull()
})

it("restores both floors from an upper-floor edit and keeps a surface drop within its room", async () => {
  const room = buildRoomModel({
    wallHeight: 2.4,
    rooms: [
      { id: "a", name: "거실", x: 0, z: 0, width: 3, depth: 2 },
      { id: "b", name: "서재", x: 3, z: 0, width: 3, depth: 2 },
    ],
  })
  const ui = await setup({
    room,
    furniture: [],
    floors: [
      { id: "base", name: "아래층", elevation: 0, height: 2.4 },
      {
        id: "up",
        name: "위층",
        elevation: 2.4,
        height: 2.4,
        room: structuredClone(room),
        furniture: [],
      },
    ],
  })
  await act(async () => {
    await ui.controller.current!.selectFloor("up")
  })
  await ui.click("마감재")
  const select = ui.container.querySelector<HTMLSelectElement>(
    'select[aria-label="마감 적용 범위"]'
  )!
  await act(async () => {
    select.value = "house"
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
  await ui.click("월넛 마루")
  const saved = ui.saved()
  expect(saved.room!.rooms.map((r) => r.floorFinish)).toEqual([
    "walnut",
    "walnut",
  ])
  expect(saved.floors![1].room!.rooms.map((r) => r.floorFinish)).toEqual([
    "walnut",
    "walnut",
  ])
  await act(async () => {
    await ui.controller.current!.setFinish(1, "wallFinish", "sage")
  })
  const dropped = ui.saved()
  expect(dropped.room).toEqual(saved.room)
  expect(dropped.floors![1].room!.rooms.map((r) => r.wallFinish)).toEqual([
    undefined,
    "sage",
  ])
  await act(async () => ui.controller.current!.undo())
  await act(async () => ui.controller.current!.undo())
  expect(ui.controller.current!.project.activeFloorId).toBe("up")
  expect(ui.saved().room).toEqual(room)
  expect(ui.saved().floors![1].room).toEqual(room)
  await ui.click("위층 전체로 돌아가기")
  expect(ui.container.querySelector(".panel-header h2")?.textContent).toBe(
    "위층 전체"
  )
})

it("hides a locked chair from this browser's views and restores it from the placed list without changing the house", async () => {
  const item = { ...sampleProject.furniture[0], locked: true, rotation: 37 }
  const ui = await setup({ furniture: [item] })
  const original = localStorage.getItem("kokoro-remodel-project-v1")
  const visible = () =>
    ui.container
      .querySelector("[data-scene-items]")
      ?.getAttribute("data-scene-items")
  expect(visible()).toBe(item.id)
  await ui.click(item.name + " 편집")
  await ui.click("편집 보기에서 숨기기")
  expect(visible()).toBe("")
  expect(localStorage.getItem("kokoro-remodel-project-v1")).toBe(original)
  expect(
    ui.container.querySelector('[aria-label="검증 내역"]')?.textContent
  ).toContain(item.name)
  await act(async () => ui.controller.current!.undo())
  expect(visible()).toBe(item.id)
  await act(async () => ui.controller.current!.redo())
  expect(visible()).toBe("")
  await ui.click("배치한 가구 1")
  await ui.click(item.name + " 다시 표시")
  expect(visible()).toBe(item.id)
  expect(ui.saved().furniture).toEqual([item])
})

it("keeps the original warning and does not hide furniture if the browser cannot store the preference", async () => {
  const item = { ...sampleProject.furniture[0], x: -5, z: -5 }
  const ui = await setup({ furniture: [item] })
  const scene = () =>
    ui.container
      .querySelector("[data-scene-items]")
      ?.getAttribute("data-scene-items")
  expect(placementIssues(ui.saved())).toHaveLength(1)
  await act(async () => ui.controller.current!.selectFurniture(item.id))
  const storage = localStorage
  vi.stubGlobal("localStorage", {
    getItem: storage.getItem.bind(storage),
    setItem() {
      throw new DOMException("full", "QuotaExceededError")
    },
  })
  await ui.click("편집 보기에서 숨기기")
  expect(scene()).toBe(item.id)
  expect(ui.controller.current!.canUndo).toBe(false)
  expect(ui.controller.current!.notice?.text).toContain("저장하지 못했어요")
  vi.stubGlobal("localStorage", storage)
  await ui.click("편집 보기에서 숨기기")
  expect(scene()).toBe("")
  expect(placementIssues(ui.saved())).toHaveLength(1)
  expect(ui.container.textContent).toContain("배치 확인")
})

it("opens the same item ID visibly upstairs and in a copy and retains the original home's hidden preference", async () => {
  const item = { ...sampleProject.furniture[0] }
  const room = structuredClone(sampleProject.room!)
  const ui = await setup({
    room,
    furniture: [item],
    floors: [
      { id: "base", name: "1층", elevation: 0, height: 2.4 },
      {
        id: "up",
        name: "2층",
        elevation: 2.4,
        height: 2.4,
        room,
        furniture: [structuredClone(item)],
      },
    ],
  })
  const scene = () =>
    ui.container
      .querySelector("[data-scene-items]")
      ?.getAttribute("data-scene-items")
  await act(async () => ui.controller.current!.selectFurniture(item.id))
  await ui.click("편집 보기에서 숨기기")
  expect(scene()).toBe("")
  await act(async () => {
    await ui.controller.current!.selectFloor("up")
  })
  expect(scene()).toBe(item.id)
  await act(async () => {
    await ui.controller.current!.selectFloor("base")
  })
  expect(scene()).toBe("")
  const original = ui.controller.current!.project.id
  await act(async () => {
    await ui.controller.current!.copyManagedProject("사본")
  })
  expect(ui.controller.current!.project.id).not.toBe(original)
  expect(scene()).toBe(item.id)
  await act(async () => {
    await ui.controller.current!.openManagedProject(original)
  })
  expect(scene()).toBe("")
})
