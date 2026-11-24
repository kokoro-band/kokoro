// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { designTemplates } from "../home/templates"
import { makeThumbnail } from "./render-image"
import { defaultRenderSettings } from "./render-math"
import { renderShot } from "./render-shot"
import { createMemoryAdapter, createRenderStore } from "./render-store"
import { TemplateRenderPreview } from "./TemplateRenderPreview"
import { templatePreviewKey } from "./template-preview-key"
import { useProjectCover } from "./useProjectCover"

vi.mock("./render-image", () => ({ makeThumbnail: vi.fn() }))
vi.mock("./render-shot", () => ({ renderShot: vi.fn() }))

let host: HTMLElement
let root: ReturnType<typeof createRoot>
let intersect: (visible: boolean) => void = () => {}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.mocked(makeThumbnail).mockResolvedValue(
    new Blob(["thumb"], { type: "image/jpeg" })
  )
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        intersect = (visible) => callback([{ isIntersecting: visible }])
      }
      observe() {}
      disconnect() {}
    }
  )
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

function Cover({
  projectId,
  store,
}: {
  projectId: string
  store: ReturnType<typeof createRenderStore>
}) {
  const url = useProjectCover(projectId, store)
  return url ? <img alt="대표" src={url} /> : <span>대표 없음</span>
}

describe("대표 이미지", () => {
  it("대표 이미지를 정하면 카드 이미지 주소를 돌려줘요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    await act(async () => root.render(<Cover projectId="a" store={store} />))
    expect(document.body.textContent).toContain("대표 없음")
    await act(async () => {
      await store.saveRender({
        id: "r1",
        projectId: "a",
        projectName: "집",
        width: 960,
        height: 540,
        kind: "still",
        viewLabel: "조감도",
        resolution: "standard",
        settings: defaultRenderSettings(),
        png: new Blob(["png"]),
        thumbnail: new Blob(["thumb"]),
      })
      await store.setCover("a", "r1")
    })
    expect(document.querySelector("img")?.getAttribute("src")).toMatch(/^blob:/)
  })
})

describe("템플릿 렌더 미리보기", () => {
  const template = designTemplates[0]

  it("화면에 보일 때만 렌더링하고 결과를 보관해요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    vi.mocked(renderShot).mockResolvedValue(
      new Blob(["render"], { type: "image/png" })
    )
    await act(async () =>
      root.render(<TemplateRenderPreview template={template} store={store} />)
    )
    expect(renderShot).not.toHaveBeenCalled()
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy()
    await act(async () => intersect(true))
    expect(renderShot).toHaveBeenCalledWith(
      expect.objectContaining({ room: template.room }),
      expect.objectContaining({ view: "orbit" }),
      expect.anything()
    )
    expect(document.querySelector("img")?.getAttribute("alt")).toContain(
      template.title
    )
    expect(await store.getPreview(templatePreviewKey(template))).not.toBeNull()
  })

  it("보관한 미리보기가 있으면 다시 렌더링하지 않고 실패하면 아무것도 그리지 않아요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    await store.savePreview(templatePreviewKey(template), new Blob(["cached"]))
    await act(async () =>
      root.render(<TemplateRenderPreview template={template} store={store} />)
    )
    await act(async () => intersect(true))
    expect(renderShot).not.toHaveBeenCalled()
    expect(document.querySelector("img")).toBeTruthy()

    const other = designTemplates[1]
    vi.mocked(renderShot).mockRejectedValue(new Error("WebGL 없음"))
    await act(async () =>
      root.render(<TemplateRenderPreview template={other} store={store} />)
    )
    await act(async () => intersect(true))
    expect(host.innerHTML).toBe("")
  })
})
