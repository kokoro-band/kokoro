// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterAll, afterEach, expect, it, vi } from "vite-plus/test"
import App from "./App"
import { sampleProject } from "./features/studio/data"
import { request } from "./lib/http-client"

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

it("lists the saved alternatives and keeps the original editor when loading a project fails", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const original = { ...sampleProject, room: undefined, revision: 2 }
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
  // 프로젝트 줄은 이름과 수정일, 가구 수를 모두 이름으로 읽힙니다.
  const projectRow = (name: string) =>
    [...document.querySelectorAll<HTMLButtonElement>(".managed-project")].find(
      (node) => node.querySelector("strong")?.textContent === name
    )
  async function openProject(name: string) {
    const row = projectRow(name)
    expect(row, name).toBeDefined()
    expect(row!.textContent).toMatch(/수정 · 가구 \d+개/)
    await act(async () => row!.click())
  }
  await vi.waitFor(() =>
    expect(byName(original.name + " 프로젝트 메뉴")).toBeDefined()
  )
  await click(original.name + " 프로젝트 메뉴")
  await click("내 프로젝트")
  await vi.waitFor(() => expect(projectRow("사본 배치안")).toBeDefined())
  await openProject("사본 배치안")
  expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
    "서버에 연결하지 못했어요."
  )
  expect(byName(original.name + " 프로젝트 메뉴")).toBeDefined()
  offline = false
  await openProject("사본 배치안")
  expect(byName(alternative.name + " 프로젝트 메뉴")).toBeDefined()
  expect(localStorage.getItem("kokoro-active-server-project-v1")).toBe(
    alternative.id
  )
})
