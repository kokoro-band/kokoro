// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"

import { sampleProject } from "../data"
import { buildEstimate } from "../estimate"
import { SummaryTabs } from "./SummaryTabs"

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  vi.unstubAllGlobals()
})

async function render(project = sampleProject) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const onEnterRoom = vi.fn()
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
        <SummaryTabs
          project={project}
          onEnterRoom={onEnterRoom}
          onStartArranging={() => {}}
          onOpenStructure={() => {}}
        />
      </SnackbarProvider>
    )
  )
  return { container, onEnterRoom }
}

function tab(container: HTMLElement, name: string) {
  const found = [...container.querySelectorAll("[role=tab]")].find(
    (item) => item.textContent?.trim() === name
  )
  if (!(found instanceof HTMLElement)) throw new Error(`tab ${name} missing`)
  return found
}

function visibleHeading(container: HTMLElement) {
  const panel = container.querySelector("[role=tabpanel][aria-hidden=false]")
  return panel?.querySelector("h1")?.textContent
}

describe("SummaryTabs", () => {
  it("opens on the estimate, without a separate summary tab, and keeps room actions", async () => {
    const { container, onEnterRoom } = await render()
    expect(
      [...container.querySelectorAll("[role=tab]")].map((item) =>
        item.textContent?.trim()
      )
    ).toEqual(["견적서", "시방서"])
    expect(tab(container, "견적서").getAttribute("aria-selected")).toBe("true")
    expect(visibleHeading(container)).toBe("견적서")
    expect(container.textContent).not.toContain("가구 내역")
    expect(container.textContent).toContain(
      `가구 ${sampleProject.furniture.length}개`
    )
    const enter = [...container.querySelectorAll("button")].find(
      (item) => item.textContent === "이 방 배치하기"
    )
    await act(async () => enter?.click())
    const firstRoom = buildEstimate(sampleProject).sections[0].title
    expect(onEnterRoom).toHaveBeenCalledWith(
      sampleProject.room!.rooms.findIndex((room) => room.name === firstRoom)
    )
  })

  it("switches documents and keeps the VAT choice across tabs", async () => {
    const { container } = await render()
    const toggle = () =>
      container.querySelector<HTMLInputElement>(
        "[role=tabpanel][aria-hidden=false] input[type=checkbox]"
      )
    await act(async () => toggle()?.click())
    expect(toggle()?.checked).toBe(true)

    await act(async () => tab(container, "시방서").click())
    expect(visibleHeading(container)).toBe("시방서")
    await act(async () => tab(container, "견적서").click())
    expect(toggle()?.checked).toBe(true)
    expect(container.textContent).toContain("부가세 (10%)")
  })

  it("explains an empty estimate and still offers the specification", async () => {
    const { container } = await render({ ...sampleProject, furniture: [] })
    expect(container.textContent).toContain("아직 놓은 가구가 없어요")
    expect(
      [...container.querySelectorAll("button")].some(
        (item) => item.textContent === "가구 놓으러 가기"
      )
    ).toBe(true)
    await act(async () => tab(container, "시방서").click())
    expect(visibleHeading(container)).toBe("시방서")
    expect(container.textContent).toContain("방 10곳")
  })
})
