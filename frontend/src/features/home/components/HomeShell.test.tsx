// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { parseRoute } from "@/lib/hash-route"
import {
  createFolder,
  createWorkspaceProject,
  trashProject,
} from "../workspace-store"
import { HomeShell } from "./HomeShell"

const values = new Map<string, string>()
const cleanups: (() => void)[] = []
beforeEach(() => {
  values.clear()
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  sessionStorage.clear()
  history.replaceState(null, "", "#/")
})
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
})

async function flush() {
  // React Query delivers results on a zero-delay timer.
  for (let round = 0; round < 3; round++)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
      for (let i = 0; i < 20; i++) await Promise.resolve()
    })
}

async function renderShell(hash: string) {
  const client = new QueryClient()
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    client.clear()
    container.remove()
  })
  act(() =>
    root.render(
      <QueryClientProvider client={client}>
        <SnackbarProvider>
          <HomeShell route={parseRoute(hash)}>
            <h1>본문</h1>
          </HomeShell>
        </SnackbarProvider>
      </QueryClientProvider>
    )
  )
  await flush()
  return container
}

function link(container: HTMLElement, name: string) {
  return [...container.querySelectorAll<HTMLAnchorElement>("nav a")].find(
    (node) => node.textContent?.includes(name)
  )
}

describe("HomeShell", () => {
  it("lists the workspace sections, folders, and the trash count", async () => {
    const kept = await createWorkspaceProject({
      name: "남길 집",
      origin: { kind: "blank" },
    })
    for (const name of ["버릴 집", "또 버릴 집"]) {
      const project = await createWorkspaceProject({
        name,
        origin: { kind: "blank" },
      })
      await trashProject(project.id)
    }
    const folder = await createFolder("우리 가족")
    expect(kept.id).toBeTruthy()

    const container = await renderShell("#/projects/trash")

    expect(container.querySelector("nav")?.getAttribute("aria-label")).toBe(
      "홈 메뉴"
    )
    expect(link(container, "시작하기")?.getAttribute("href")).toBe("#/")
    expect(link(container, "전체 프로젝트")?.getAttribute("href")).toBe(
      "#/projects"
    )
    expect(link(container, "즐겨찾기")?.getAttribute("href")).toBe(
      "#/projects/bookmarks"
    )
    expect(link(container, "템플릿")?.getAttribute("href")).toBe("#/templates")
    expect(link(container, "우리 가족")?.getAttribute("href")).toBe(
      `#/projects/folders/${folder.id}`
    )
    const trash = link(container, "휴지통")
    expect(trash?.getAttribute("aria-current")).toBe("page")
    expect(trash?.textContent).toContain("2")
    expect(trash?.getAttribute("aria-label")).toBe("휴지통, 프로젝트 2개")
    expect(
      link(container, "전체 프로젝트")?.getAttribute("aria-current")
    ).toBeNull()
    expect(container.querySelector("main#home-main h1")?.textContent).toBe(
      "본문"
    )
    expect(
      container.querySelector<HTMLAnchorElement>('a[href="#home-main"]')
        ?.textContent
    ).toBe("본문으로 건너뛰기")
  })

  it("skips to the content without leaving the current page", async () => {
    window.location.hash = "#/projects/trash"
    const container = await renderShell("#/projects/trash")
    const skip = container.querySelector<HTMLAnchorElement>(".home-skip-link")!
    await act(async () => skip.click())
    expect(window.location.hash).toBe("#/projects/trash")
    expect(document.activeElement?.id).toBe("home-main")
  })

  it("links the AI helper and has no request tracker", async () => {
    const container = await renderShell("#/assistant")
    expect(link(container, "추천 도우미")?.getAttribute("href")).toBe(
      "#/assistant"
    )
    expect(link(container, "견적·상담 요청")).toBeUndefined()
  })

  it("has no 도움말 group in the sidebar", async () => {
    const container = await renderShell("#/")
    expect(container.textContent).not.toContain("도움말")
    expect(link(container, "사용 가이드")).toBeUndefined()
    expect(link(container, "업데이트 소식")).toBeUndefined()
  })

  it("opens the new project chooser and collapses the sidebar", async () => {
    const container = await renderShell("#/")
    expect(link(container, "시작하기")?.getAttribute("aria-current")).toBe(
      "page"
    )
    const create = [...container.querySelectorAll("a")].find(
      (node) => node.textContent?.trim() === "새 프로젝트"
    )
    expect(create?.getAttribute("href")).toBe("#/new")

    const toggle = container.querySelector<HTMLButtonElement>(
      'button[aria-label="사이드바 접기"]'
    )
    expect(toggle).not.toBeNull()
    await act(async () => toggle!.click())
    expect(
      container.querySelector('button[aria-label="사이드바 펼치기"]')
    ).not.toBeNull()
    expect(
      container.querySelector(".home-shell")?.getAttribute("data-collapsed")
    ).toBe("true")
  })

  it("keeps the notification bell in the sidebar without a global search", async () => {
    const container = await renderShell("#/")
    expect(container.querySelector('input[type="search"]')).toBeNull()
    expect(
      container.querySelector('#home-sidebar button[aria-label^="알림"]')
    ).not.toBeNull()
  })
})
