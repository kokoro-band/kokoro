// @vitest-environment happy-dom
import { act, type ReactNode } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { defaultRenderSettings } from "./render-math"
import { createMemoryAdapter, createRenderStore } from "./render-store"
import { GalleryPage } from "./GalleryPage"
import { RenderGallery } from "./RenderGallery"

vi.mock("./PanoramaViewer", () => ({
  PanoramaViewer: ({ label }: { label: string }) => (
    <div data-testid="panorama">{label} 파노라마 보기</div>
  ),
}))

let host: HTMLElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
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

async function choose(label: string, value: string) {
  const select = document.querySelector<HTMLSelectElement>(
    `select[aria-label="${label}"]`
  )
  if (!select) throw new Error(`선택 없음: ${label}`)
  await act(async () => {
    select.value = value
    select.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

async function key(target: Element | null, name: string) {
  await act(async () => {
    target?.dispatchEvent(
      new KeyboardEvent("keydown", { key: name, bubbles: true })
    )
  })
}

async function seed() {
  const store = createRenderStore(createMemoryAdapter())
  const base = {
    width: 960,
    height: 540,
    settings: defaultRenderSettings(),
    png: new Blob(["png"], { type: "image/png" }),
    thumbnail: new Blob(["thumb"], { type: "image/jpeg" }),
  }
  await store.saveRender({
    ...base,
    id: "living",
    createdAt: "2026-11-18T03:00:00Z",
    projectId: "a",
    projectName: "성수동 집",
    kind: "still",
    viewLabel: "거실 눈높이",
    resolution: "standard",
  })
  await store.saveRender({
    ...base,
    id: "bird",
    createdAt: "2026-11-18T02:00:00Z",
    projectId: "a",
    projectName: "성수동 집",
    kind: "still",
    viewLabel: "조감도",
    resolution: "2k",
  })
  await store.saveRender({
    ...base,
    id: "pano",
    createdAt: "2026-11-18T01:00:00Z",
    projectId: "a",
    projectName: "성수동 집",
    kind: "panorama",
    viewLabel: "파노라마",
    resolution: "standard",
    width: 2048,
    height: 1024,
  })
  await store.saveRender({
    ...base,
    id: "other",
    createdAt: "2026-11-18T00:00:00Z",
    projectId: "b",
    projectName: "판교 집",
    kind: "still",
    viewLabel: "침실",
    resolution: "4k",
  })
  return store
}

describe("렌더 갤러리", () => {
  it("프로젝트 이미지 수를 보여 주고 종류와 화질로 걸러요", async () => {
    const store = await seed()
    await mount(
      <RenderGallery projectId="a" store={store} onClose={() => {}} />
    )
    expect(document.body.textContent).toContain("3개의 이미지")
    await choose("렌더샷 종류", "panorama")
    expect(document.body.textContent).toContain("1개의 이미지")
    await choose("렌더샷 종류", "all")
    await choose("화질", "2k")
    expect(document.body.textContent).toContain("1개의 이미지")
    expect(button("조감도 열기")).toBeTruthy()
    await choose("화질", "4k")
    expect(document.body.textContent).toContain(
      "이 조건에 맞는 렌더 이미지가 없어요"
    )
  })

  it("모든 프로젝트를 볼 때는 프로젝트로 걸러요", async () => {
    const store = await seed()
    await mount(<GalleryPage store={store} />)
    expect(document.body.textContent).toContain("4개의 이미지")
    await choose("프로젝트", "b")
    expect(document.body.textContent).toContain("1개의 이미지")
    expect(button("침실 열기")).toBeTruthy()
  })

  it("크게 보기에서 화살표로 넘기고 Esc로 닫아요", async () => {
    const store = await seed()
    await mount(
      <RenderGallery projectId="a" store={store} onClose={() => {}} />
    )
    await click("거실 눈높이 열기")
    const lightbox = document.querySelector(
      '[role="dialog"][aria-label="렌더샷 보기"]'
    )
    expect(lightbox?.textContent).toContain("거실 눈높이")
    expect(
      lightbox?.querySelector("a[download]")?.getAttribute("download")
    ).toMatch(/\.png$/)
    await key(lightbox, "ArrowRight")
    expect(lightbox?.textContent).toContain("조감도")
    await key(lightbox, "ArrowRight")
    expect(lightbox?.textContent).toContain("파노라마 파노라마 보기")
    await key(lightbox, "ArrowLeft")
    expect(lightbox?.textContent).toContain("조감도")
    await key(lightbox, "Escape")
    expect(document.querySelector('[aria-label="렌더샷 보기"]')).toBeNull()
  })

  it("대표 이미지로 정하고 확인한 뒤 삭제해요", async () => {
    const store = await seed()
    await mount(
      <RenderGallery projectId="a" store={store} onClose={() => {}} />
    )
    await click("조감도 열기")
    await click("대표 이미지로 설정")
    expect(await store.getCover("a")).toBe("bird")
    expect(document.body.textContent).toContain("대표 이미지")
    await click("삭제")
    expect(await store.listRenders({ projectId: "a" })).toHaveLength(3)
    await click("렌더샷 삭제")
    expect(
      (await store.listRenders({ projectId: "a" })).map(({ id }) => id)
    ).toEqual(["living", "pano"])
    expect(document.body.textContent).toContain("2개의 이미지")
    expect(await store.getCover("a")).toBeNull()
  })
})

it("저장한 렌더샷이 없으면 필터 대신 빈 상태와 프로젝트로 가는 버튼을 보여 줘요", async () => {
  const store = createRenderStore(createMemoryAdapter())
  await mount(<GalleryPage store={store} />)
  expect(document.body.textContent).toContain("아직 렌더 이미지가 없어요")
  expect(document.body.textContent).not.toContain("모든 렌더샷")
  expect(document.body.textContent).not.toContain("0개의 이미지")
  const open = [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "프로젝트 열기"
  )
  expect(open).toBeDefined()
})
