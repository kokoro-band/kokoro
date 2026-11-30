// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterAll, afterEach, expect, it, vi } from "vite-plus/test"
import App from "./App"
import { sampleProject } from "./features/studio/data"
import { ApiError, request } from "./lib/http-client"

vi.hoisted(() => vi.stubEnv("VITE_API_MODE", "server"))
vi.mock("./lib/http-client", async (original) => ({
  ...(await original<object>()),
  request: vi.fn(),
}))
vi.mock("./lib/use-media-query", () => ({ useMediaQuery: () => false }))
vi.mock("./features/studio/components/SceneEditor", () => ({
  SceneEditor: () => null,
}))
const cleanups: (() => void)[] = []
afterAll(() => vi.unstubAllEnvs())
afterEach(() => {
  cleanups.splice(0).forEach((clean) => clean())
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

async function renderStudio() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const container = document.body.appendChild(document.createElement("div"))
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    client.clear()
    container.remove()
  })
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    )
  )
  const byName = (name: string) =>
    [
      ...document.querySelectorAll<HTMLElement>('button,[role="menuitem"]'),
    ].find(
      (node) =>
        !node.closest("[hidden]") &&
        (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
    )
  async function click(name: string) {
    const node = byName(name)
    expect(node, name).toBeDefined()
    await act(async () => node!.click())
  }
  return { byName, click }
}

it("lists the saved alternatives and keeps the original editor when loading a project fails", async () => {
  const original = { ...sampleProject, room: undefined, revision: 2 }
  localStorage.setItem(
    "kokoro-project-v2:guest-only",
    JSON.stringify({
      ...original,
      id: "guest-only",
      name: "기기에서만 보이는 집",
    })
  )
  const alternative = { ...original, id: "alternative", name: "사본 배치안" }
  let offline = true
  vi.mocked(request).mockImplementation(async ({ url }) => {
    if (url === "/projects") return [alternative, original]
    if (url === "/projects/" + original.id) return original
    if (url === "/projects/alternative") {
      if (offline) throw Error("서버에 연결하지 못했어요.")
      return alternative
    }
    throw Error("지원하지 않는 테스트 요청")
  })
  const { byName, click } = await renderStudio()
  await vi.waitFor(() =>
    expect(byName(original.name + " 프로젝트 메뉴")).toBeDefined()
  )
  await click(original.name + " 프로젝트 메뉴")
  await click("내 프로젝트")
  await vi.waitFor(() => expect(byName("사본 배치안 열기")).toBeDefined())
  expect(byName("기기에서만 보이는 집 열기")).toBeUndefined()
  expect(byName("사본 배치안 삭제")).toBeUndefined()
  await click("사본 배치안 열기")
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    "서버에 연결하지 못했어요."
  )
  expect(byName(original.name + " 프로젝트 메뉴")).toBeDefined()
  offline = false
  await click("사본 배치안 열기")
  expect(byName(alternative.name + " 프로젝트 메뉴")).toBeDefined()
  expect(localStorage.getItem("kokoro-active-server-project-v1")).toBe(
    alternative.id
  )
})

it("keeps the current view when the example is gone and retries a temporary failure from the editor", async () => {
  const mine = { ...sampleProject, id: "mine", name: "우리 집", revision: 0 }
  localStorage.setItem("kokoro-active-server-project-v1", mine.id)
  let failure: number | null = 404
  vi.mocked(request).mockImplementation(async ({ url }) => {
    if (url === "/projects/mine") return mine
    if (url === "/projects/" + sampleProject.id) {
      if (failure) throw new ApiError("예제 요청 실패", failure, failure >= 500)
      return { ...sampleProject, revision: 0 }
    }
    throw Error("지원하지 않는 테스트 요청")
  })
  const { byName, click } = await renderStudio()
  await vi.waitFor(() => expect(byName("내역")).toBeDefined())
  await click("내역")
  await click("우리 집 프로젝트 메뉴")
  await click("예제 집 열기")
  expect(document.body.textContent).toContain("가구 내역")
  expect(document.body.textContent).toContain("예제 집을 찾을 수 없어요.")
  expect(localStorage.getItem("kokoro-active-server-project-v1")).toBe(mine.id)
  failure = 503
  await click("우리 집 프로젝트 메뉴")
  await click("예제 집 열기")
  expect(document.body.textContent).toContain("가구 내역")
  await vi.waitFor(() => expect(byName("다시 열기")).toBeDefined())
  failure = null
  await click("다시 열기")
  await vi.waitFor(() =>
    expect(byName(sampleProject.name + " 프로젝트 메뉴")).toBeDefined()
  )
  expect(localStorage.getItem("kokoro-active-server-project-v1")).toBe(
    sampleProject.id
  )
})
