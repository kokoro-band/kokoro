// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { sampleProject } from "../data"
import { SpecificationDocument } from "./SpecificationDocument"

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function render() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(async () => {
    await act(async () => root.unmount())
    container.remove()
  })
  await act(async () =>
    root.render(
      <SnackbarProvider>
        <SpecificationDocument
          project={sampleProject}
          now={new Date("2026-11-18T09:30:00.000Z")}
        />
      </SnackbarProvider>
    )
  )
  return container
}

function tableByCaption(container: HTMLElement, caption: string) {
  const table = [...container.querySelectorAll("table")].find(
    (item) => item.caption?.textContent === caption
  )
  if (!table) throw new Error(`table ${caption} missing`)
  return table
}

describe("SpecificationDocument", () => {
  it("shows the overview with area in ㎡ and 평 and opening counts", async () => {
    const container = await render()
    expect(container.querySelector("h1")?.textContent).toBe("시방서")
    expect(container.textContent).toContain("성수동 단독주택")
    expect(container.textContent).toContain("2026년 11월 18일")
    const overview = container.querySelector("dl.doc-overview")
    expect(overview?.textContent).toContain("56.96㎡")
    expect(overview?.textContent).toContain("17.23평")
    expect(overview?.textContent).toContain("방 10곳")
    expect(overview?.textContent).toContain("문 8개 · 창 8개")
  })

  it("renders room, opening and furniture tables with header scopes", async () => {
    const container = await render()
    const rooms = tableByCaption(container, "방별 면적과 개구부")
    expect(rooms.querySelectorAll("tbody tr")).toHaveLength(10)
    const living = [...rooms.querySelectorAll("tbody tr")].find(
      (row) => row.querySelector("th[scope=row]")?.textContent === "거실"
    )
    expect(
      [...(living?.querySelectorAll("td") ?? [])].map((td) => td.textContent)
    ).toEqual(["12.16㎡", "3.68평", "14.00 m", "2", "1", "4"])

    const openings = tableByCaption(container, "문과 창")
    expect(openings.querySelectorAll("tbody tr")).toHaveLength(16)
    expect(openings.querySelectorAll("thead th[scope=col]")).toHaveLength(6)

    const placement = tableByCaption(container, "방별 가구 배치")
    expect(placement.textContent).toContain("셸 체어")
    expect(placement.textContent).toContain("25°")

    const schedule = tableByCaption(container, "가구 목록")
    expect(schedule.querySelectorAll("tbody tr")).toHaveLength(
      new Set(sampleProject.furniture.map((item) => item.catalogId)).size
    )
    expect(schedule.textContent).toContain("sofa-cloud")
  })

  it("prints with the browser print dialog", async () => {
    const print = vi.fn()
    vi.stubGlobal("print", print)
    const container = await render()
    const printButton = [...container.querySelectorAll("button")].find(
      (item) => item.textContent?.trim() === "인쇄 · PDF 저장"
    )
    await act(async () => printButton?.click())
    expect(print).toHaveBeenCalledOnce()
  })
})
