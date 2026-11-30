// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { afterEach, expect, it, vi } from "vite-plus/test"
import App from "./App"
import { catalog, sampleProject } from "./features/studio/data"
import { roomForFurniture } from "./features/studio/house-navigation"
import type { Project } from "./features/studio/types"

vi.mock("./features/studio/components/SceneEditor", () => ({
  SceneEditor: () => null,
}))
vi.mock("./lib/use-media-query", () => ({ useMediaQuery: () => false }))
const key = "kokoro-remodel-project-v1"
let cleanup: (() => void) | undefined
afterEach(() => {
  cleanup?.()
  localStorage.clear()
  vi.unstubAllGlobals()
})

async function open(project: Project = sampleProject) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  localStorage.setItem(key, JSON.stringify(project))
  const el = document.createElement("div")
  document.body.append(el)
  const root = createRoot(el)
  const client = new QueryClient()
  cleanup = () => {
    act(() => root.unmount())
    el.remove()
    client.clear()
  }
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <App />
      </QueryClientProvider>
    )
  )
  const click = async (name: string) => {
    const target = [...el.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) =>
        !b.closest("[hidden]") &&
        (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name
    )
    expect(target, name).toBeDefined()
    await act(async () => target!.click())
  }
  await click("가구 상품")
  const shop = el.querySelector<HTMLElement>('section[aria-label="가구 상품"]')!
  const saved = () => JSON.parse(localStorage.getItem(key)!) as Project
  const choose = async (value: string) => {
    const room = shop.querySelector<HTMLSelectElement>(
      '[aria-label="배치할 방"]'
    )!
    await act(async () => {
      room.value = value
      room.dispatchEvent(new Event("change", { bubbles: true }))
    })
  }
  return { click, shop, saved, choose }
}

it("browses every real catalogue card and repeatedly adds to the chosen room without leaving the list", async () => {
  const ui = await open()
  const cards = ui.shop.querySelectorAll("li")
  expect(cards).toHaveLength(catalog.length)
  for (const item of catalog) {
    const card = [...cards].find((node) =>
      node.textContent?.includes(item.name)
    )!
    expect(card.querySelector("img")?.getAttribute("src")).toContain(
      "/" + item.id + ".webp"
    )
    expect(card.textContent).toContain(item.price.toLocaleString("ko-KR"))
    expect(card.textContent).toContain(
      String(Number((item.width * 100).toFixed(2)))
    )
  }
  await ui.click("셸 체어 추가")
  expect(ui.saved().furniture).toHaveLength(sampleProject.furniture.length)
  expect(document.activeElement?.getAttribute("aria-label")).toBe("배치할 방")
  const rooms = sampleProject.room!.rooms
  const index = rooms.findIndex((r) => r.name === "거실")
  await ui.choose(String(index))
  await ui.click("셸 체어 추가")
  await ui.click("셸 체어 추가")
  const fresh = ui.saved().furniture.slice(sampleProject.furniture.length)
  expect(fresh).toHaveLength(2)
  expect(new Set(fresh.map((f) => f.id)).size).toBe(2)
  expect(fresh.map((f) => roomForFurniture(rooms, f))).toEqual([index, index])
  expect(ui.shop.isConnected).toBe(true)
})

it("leaves a too-large product out of a small room and keeps browsing after a failed placement", async () => {
  const ui = await open()
  const boiler = sampleProject.room!.rooms.findIndex(
    (r) => r.name === "보일러실"
  )
  expect(boiler).toBeGreaterThanOrEqual(0)
  await ui.choose(String(boiler))
  await ui.click("클라우드 소파 추가")
  expect(ui.saved().furniture).toEqual(sampleProject.furniture)
  expect(ui.shop.isConnected).toBe(true)
  expect(document.body.textContent).toMatch(/공간이 없어요|놓을 자리가 없어요/)
})

it("places furniture in the active upper floor without modifying the first floor", async () => {
  const room = structuredClone(sampleProject.room!)
  room.rooms = room.rooms.map((entry) => ({
    ...entry,
    name: "위층 " + entry.name,
  }))
  const ui = await open({
    ...sampleProject,
    floors: [
      { id: "ground", name: "1층", elevation: 0, height: 2.6 },
      {
        id: "upper",
        name: "2층",
        elevation: 2.6,
        height: 2.6,
        room,
        furniture: [],
      },
    ],
  })
  await ui.click("편집할 층: 1층")
  await vi.waitFor(() =>
    expect(document.querySelector('[role="menu"]')).not.toBeNull()
  )
  const upper = [
    ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((node) => node.textContent?.startsWith("2층"))!
  await act(async () => upper.click())
  const select = ui.shop.querySelector<HTMLSelectElement>(
    '[aria-label="배치할 방"]'
  )!
  const target = [...select.options].find((o) => o.text === "위층 거실")
  expect(target).toBeDefined()
  await ui.choose(target!.value)
  await ui.click("셸 체어 추가")
  const saved = ui.saved()
  expect(saved.furniture).toEqual(sampleProject.furniture)
  expect(
    saved.floors
      ?.find((f) => f.id === "upper")
      ?.furniture?.map((f) => f.catalogId)
  ).toEqual(["chair-shell"])
})

it("keeps the just-placed selection in its room and clears it when the destination changes", async () => {
  const ui = await open()
  const rooms = sampleProject.room!.rooms
  await ui.choose(String(rooms.findIndex((room) => room.name === "거실")))
  await ui.click("포엥 암체어 라이트베이지 추가")
  await ui.click("배치 화면")
  expect(document.querySelector(".inspector-identity h2")?.textContent).toBe(
    "포엥 암체어 라이트베이지"
  )
  await ui.click("가구 상품")
  await ui.choose(String(rooms.findIndex((room) => room.name === "안방")))
  await ui.click("배치 화면")
  expect(document.querySelector(".inspector-identity h2")).toBeNull()
})
