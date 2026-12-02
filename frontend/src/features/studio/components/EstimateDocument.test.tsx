// @vitest-environment happy-dom
import { act, useState } from "react"
import { createRoot } from "react-dom/client"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { catalog, sampleProject } from "../data"
import { formatPrice } from "../format"
import type { Project } from "../types"
import { EstimateDocument } from "./EstimateDocument"

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const now = new Date("2026-11-18T09:30:00.000Z")

async function render(project: Project = sampleProject) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  function Harness() {
    const [includeVat, setIncludeVat] = useState(false)
    return (
      <EstimateDocument
        project={project}
        includeVat={includeVat}
        onIncludeVatChange={setIncludeVat}
        now={now}
      />
    )
  }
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
        <Harness />
      </SnackbarProvider>
    )
  )
  return container
}

function button(container: HTMLElement, name: string) {
  const found = [...container.querySelectorAll("button")].find(
    (item) => item.textContent?.trim() === name
  )
  if (!found) throw new Error(`button ${name} missing`)
  return found
}

function cellText(row: HTMLTableRowElement | null | undefined) {
  return [...(row?.cells ?? [])].map((cell) => cell.textContent?.trim())
}

describe("EstimateDocument", () => {
  it("shows the project, date, disclaimer and a table grouped by room", async () => {
    const container = await render()
    expect(container.querySelector("h1")?.textContent).toBe("견적서")
    expect(container.textContent).toContain("성수동 단독주택")
    expect(container.textContent).toContain("2026년 11월 18일")
    expect(container.querySelector("[role=note]")?.textContent).toContain(
      "예시 가격 기준"
    )

    const table = container.querySelector("table")
    expect(table).not.toBeNull()
    const columns = [...(table?.querySelectorAll("thead th") ?? [])]
    expect(columns.map((th) => th.textContent)).toEqual([
      "품목",
      "규격",
      "수량",
      "단가",
      "금액",
    ])
    expect(columns.every((th) => th.getAttribute("scope") === "col")).toBe(true)
    const groups = [
      ...(table?.querySelectorAll("tbody th[scope=rowgroup]") ?? []),
    ].map((group) => group.textContent)
    expect(groups).toContain("거실")

    const sofa = catalog.find((item) => item.id === "sofa-cloud")
    const sofaRow = [...(table?.querySelectorAll("tbody tr") ?? [])].find(
      (row) =>
        row.querySelector("th[scope=row]")?.textContent === "클라우드 소파"
    )
    expect(cellText(sofaRow as HTMLTableRowElement)).toEqual([
      "클라우드 소파",
      "2.2 × 0.92 m",
      "1개",
      formatPrice(sofa?.price ?? 0),
      formatPrice(sofa?.price ?? 0),
    ])
    expect(sofaRow?.querySelector(".type-numeric")).not.toBeNull()
  })

  it("adds VAT to the total when the toggle is checked", async () => {
    const container = await render()
    const subtotal = sampleProject.furniture.reduce(
      (sum, item) =>
        sum +
        (catalog.find((entry) => entry.id === item.catalogId)?.price ?? 0),
      0
    )
    const total = () =>
      container.querySelector("tfoot tr:last-child td")?.textContent
    expect(total()).toBe(formatPrice(subtotal))
    expect(container.textContent).toContain("부가세 별도")

    const toggle = container.querySelector<HTMLInputElement>(
      "input[type=checkbox]"
    )
    expect(toggle?.closest("label")?.textContent).toContain("부가세 포함")
    await act(async () => toggle?.click())
    expect(toggle?.checked).toBe(true)
    expect(total()).toBe(formatPrice(subtotal + Math.round(subtotal * 0.1)))
    expect(container.textContent).toContain("부가세 (10%)")
  })

  it("prints with the browser print dialog", async () => {
    const print = vi.fn()
    vi.stubGlobal("print", print)
    const container = await render()
    await act(async () => button(container, "인쇄 · PDF 저장").click())
    expect(print).toHaveBeenCalledOnce()
  })

  it("downloads a CSV that starts with a UTF-8 BOM", async () => {
    const blobs: Blob[] = []
    vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
      if (blob instanceof Blob) blobs.push(blob)
      return "blob:estimate"
    })
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {})
    const names: string[] = []
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(
      function (this: HTMLAnchorElement) {
        names.push(this.download)
      }
    )
    const container = await render()
    await act(async () => button(container, "CSV 내보내기").click())
    expect(names).toEqual(["성수동 단독주택-견적서.csv"])
    expect(blobs[0].type).toBe("text/csv;charset=utf-8")
    const bytes = new Uint8Array(await blobs[0].arrayBuffer())
    expect(Array.from(bytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
  })

  it("copies a plain text summary", async () => {
    const writeText = vi.fn(async (_text: string) => {})
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText)
    const container = await render()
    await act(async () => button(container, "텍스트 복사").click())
    expect(writeText).toHaveBeenCalledOnce()
    expect(writeText.mock.calls[0][0]).toContain("성수동 단독주택 견적서")
    expect(writeText.mock.calls[0][0]).toContain("예시 가격")
  })

  it("explains an empty estimate instead of showing an empty table", async () => {
    const container = await render({ ...sampleProject, furniture: [] })
    expect(container.textContent).toContain("아직 견적에 넣을 항목이 없어요")
    expect(container.querySelector("tbody th[scope=rowgroup]")).toBeNull()
  })
})
