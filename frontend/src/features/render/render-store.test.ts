import { describe, expect, it, vi } from "vite-plus/test"

import { defaultRenderSettings } from "./render-math"
import {
  createMemoryAdapter,
  createRenderStore,
  type RenderStoreAdapter,
} from "./render-store"

const settings = defaultRenderSettings()

function input(
  projectId: string,
  overrides: Partial<{
    id: string
    createdAt: string
    kind: "still" | "panorama"
    resolution: "standard" | "2k" | "4k"
  }> = {}
) {
  return {
    projectId,
    projectName: `${projectId} 집`,
    width: 960,
    height: 540,
    kind: "still" as const,
    viewLabel: "일인칭 뷰어",
    resolution: "standard" as const,
    settings,
    png: new Blob(["png-bytes"], { type: "image/png" }),
    thumbnail: new Blob(["thumb"], { type: "image/jpeg" }),
    ...overrides,
  }
}

describe("렌더샷 저장소", () => {
  it("최신순으로 조회하고 프로젝트와 종류와 화질로 거르기", async () => {
    const store = createRenderStore(createMemoryAdapter())
    await store.saveRender(
      input("a", { id: "old", createdAt: "2026-11-17T00:00:00Z" })
    )
    await store.saveRender(
      input("b", {
        id: "pano",
        createdAt: "2026-11-18T00:00:00Z",
        kind: "panorama",
        resolution: "4k",
      })
    )
    await store.saveRender(
      input("a", {
        id: "new",
        createdAt: "2026-11-19T00:00:00Z",
        resolution: "2k",
      })
    )

    expect((await store.listRenders()).map(({ id }) => id)).toEqual([
      "new",
      "pano",
      "old",
    ])
    expect(
      (await store.listRenders({ projectId: "a" })).map(({ id }) => id)
    ).toEqual(["new", "old"])
    expect(
      (await store.listRenders({ kind: "panorama" })).map(({ id }) => id)
    ).toEqual(["pano"])
    expect(
      (await store.listRenders({ quality: "2k" })).map(({ id }) => id)
    ).toEqual(["new"])
    const [saved] = await store.listRenders({
      projectId: "a",
      quality: "standard",
    })
    expect(saved).toMatchObject({
      id: "old",
      projectName: "a 집",
      sizeBytes: 9,
      viewLabel: "일인칭 뷰어",
    })
    expect(await (await store.getRenderBlob("old"))?.text()).toBe("png-bytes")
    expect(await (await store.getRenderThumbnail("old"))?.text()).toBe("thumb")
    expect(await store.getRenderBlob("missing")).toBeNull()
  })

  it("대표 이미지는 같은 프로젝트의 렌더샷만 쓰고 삭제하면 정리해요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    await store.saveRender(input("a", { id: "a1" }))
    await store.saveRender(input("b", { id: "b1" }))
    await expect(store.setCover("a", "b1")).rejects.toThrow(/대표 이미지/)
    await store.setCover("a", "a1")
    expect(await store.getCover("a")).toBe("a1")
    await store.deleteRender("a1")
    expect(await store.getCover("a")).toBeNull()
    expect(await store.getRenderBlob("a1")).toBeNull()
  })

  it("프로젝트를 지우면 렌더샷과 대표 이미지와 저장 뷰를 모두 지워요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    await store.saveRender(input("a", { id: "a1" }))
    await store.saveRender(input("a", { id: "a2" }))
    await store.saveRender(input("b", { id: "b1" }))
    await store.setCover("a", "a2")
    await store.saveView("a", "거실 창가", settings.pose)
    await store.deleteRendersForProject("a")
    expect((await store.listRenders()).map(({ id }) => id)).toEqual(["b1"])
    expect(await store.getCover("a")).toBeNull()
    expect(await store.listSavedViews("a")).toEqual([])
  })

  it("저장 뷰를 프로젝트별로 저장하고 지워요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    const pose = { ...settings.pose, x: 1.2, yaw: 45 }
    const view = await store.saveView("a", "거실 창가", pose)
    await store.saveView("b", "다른 집", settings.pose)
    expect(await store.listSavedViews("a")).toEqual([view])
    expect(view).toMatchObject({ projectId: "a", name: "거실 창가", pose })
    await store.deleteView(view.id)
    expect(await store.listSavedViews("a")).toEqual([])
  })

  it("템플릿 미리보기를 키로 보관해요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    expect(await store.getPreview("t1@v1")).toBeNull()
    await store.savePreview("t1@v1", new Blob(["preview"]))
    expect(await (await store.getPreview("t1@v1"))?.text()).toBe("preview")
  })

  it("바뀔 때마다 구독자에게 알려요", async () => {
    const store = createRenderStore(createMemoryAdapter())
    const listener = vi.fn()
    const stop = store.subscribe(listener)
    await store.saveRender(input("a", { id: "a1" }))
    await store.setCover("a", "a1")
    stop()
    await store.deleteRender("a1")
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it("저장소 실패를 한국어로 알려요", async () => {
    const failing: RenderStoreAdapter = {
      ...createMemoryAdapter(),
      put: () => Promise.reject(new Error("QuotaExceededError")),
    }
    const store = createRenderStore(failing)
    await expect(store.saveRender(input("a"))).rejects.toThrow(
      /저장하지 못했어요/
    )
  })
})

it("이미 취소한 렌더샷은 이미지나 목록에 쓰지 않아요", async () => {
  const store = createRenderStore(createMemoryAdapter())
  const signal = AbortSignal.abort()
  await expect(
    store.saveRender(input("a", { id: "cancelled" }), signal)
  ).rejects.toMatchObject({ name: "AbortError" })
  expect(await store.listRenders()).toEqual([])
  expect(await store.getRenderBlob("cancelled")).toBeNull()
})

it("저장한 뷰 이름만 바꾸고 지운 뷰는 다시 만들지 않아요", async () => {
  const adapter = createMemoryAdapter()
  const store = createRenderStore(adapter)
  const view = await store.saveView("a", "이전 이름", settings.pose)
  const renamed = await store.renameView(view.id, "  새 이름  ")
  expect(renamed).toEqual({ ...view, name: "새 이름" })
  expect(await createRenderStore(adapter).listSavedViews("a")).toEqual([
    renamed,
  ])
  await expect(store.renameView(view.id, " ")).rejects.toThrow()
  await store.deleteView(view.id)
  await expect(store.renameView(view.id, "이미 삭제됨")).rejects.toThrow()
  expect(await store.listSavedViews("a")).toEqual([])
})
