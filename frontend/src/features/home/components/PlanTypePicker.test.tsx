// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { planTypeById, planTypeRoom } from "../plan-types"
import { listWorkspace } from "../workspace-store"
import { PlanTypePicker } from "./PlanTypePicker"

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
  history.replaceState(null, "", "#/new/plan")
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

async function renderPicker(initialPlanTypeId?: string) {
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
          <PlanTypePicker
            open
            initialPlanTypeId={initialPlanTypeId}
            onClose={() => {}}
          />
        </SnackbarProvider>
      </QueryClientProvider>
    )
  )
  await flush()
  return document.querySelector<HTMLElement>('[role="dialog"]')!
}

function row(dialog: HTMLElement, label: string) {
  return [...dialog.querySelectorAll("tr")].find(
    (node) => node.querySelector("th")?.textContent === label
  )?.textContent
}

function button(root: ParentNode, name: string) {
  return [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (node) =>
      (node.getAttribute("aria-label") ?? node.textContent)?.trim() === name
  )
}

async function chooseRadio(dialog: HTMLElement, text: string) {
  const label = [...dialog.querySelectorAll("label")].find((node) =>
    node.textContent?.includes(text)
  )
  expect(label, text).toBeDefined()
  await act(async () => label!.click())
  await flush()
}

describe("PlanTypePicker", () => {
  it("lists representative plan types grouped by property type", async () => {
    const dialog = await renderPicker()
    const groups = [...dialog.querySelectorAll("fieldset legend")].map(
      (node) => node.textContent
    )
    expect(groups).toEqual(["오피스텔", "빌라 & 연립", "아파트"])
    expect(dialog.textContent).toContain("대표 평면 유형이에요")
    expect(dialog.textContent).toContain("방 3개 · 욕실 2개")
  })

  it("updates the preview, areas, and default name as the variant and mirroring change", async () => {
    const dialog = await renderPicker("apartment-84a")
    expect(row(dialog, "전용 면적")).toContain("84㎡")
    expect(row(dialog, "전용 면적")).toContain("25.4평")
    expect(row(dialog, "공급 면적")).toContain("112㎡")
    expect(row(dialog, "발코니")).toContain("확장해 실내에 포함")
    const nameInput = dialog.querySelector<HTMLInputElement>(
      'input[name="project-name"]'
    )!
    expect(nameInput.value).toBe("84A 확장형")
    const expandedInterior = row(dialog, "실내 면적")

    await chooseRadio(dialog, "기본형")
    expect(row(dialog, "발코니")).toContain("별도")
    expect(row(dialog, "실내 면적")).not.toBe(expandedInterior)
    expect(nameInput.value).toBe("84A 기본형")
    expect(
      dialog.querySelector('.plan-picker-preview svg[role="img"]')
    ).not.toBeNull()

    const mirror = button(dialog, "좌우 반전")!
    expect(mirror.getAttribute("aria-pressed")).toBe("false")
    await act(async () => mirror.click())
    expect(mirror.getAttribute("aria-pressed")).toBe("true")
    await flush()
    expect(mirror.getAttribute("type")).toBe("button")
    expect((await listWorkspace()).projects).toHaveLength(0)

    await act(async () => button(dialog, "이 평면으로 시작하기")!.click())
    await flush()

    const plan = planTypeById("apartment-84a")!
    const expected = planTypeRoom(plan, {
      variant: "basic",
      mirrorX: true,
      mirrorZ: false,
    })
    const { projects } = await listWorkspace()
    expect(projects).toHaveLength(1)
    expect(projects[0].name).toBe("84A 기본형")
    expect(projects[0].room?.outline).toEqual(expected.outline)
    expect(projects[0].room?.rooms.map((entry) => entry.name)).toEqual(
      expected.rooms.map((entry) => entry.name)
    )
    expect(projects[0].furniture).toEqual([])
    expect(projects[0].meta.origin).toEqual({
      kind: "planType",
      planTypeId: "apartment-84a",
      label: "84A 기본형",
    })
    expect(window.location.hash).toBe(`#/project/${projects[0].id}`)
  })

  it("keeps a typed project name when switching plans", async () => {
    const dialog = await renderPicker("apartment-59a")
    const input = dialog.querySelector<HTMLInputElement>(
      'input[name="project-name"]'
    )!
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value"
      )!.set!.call(input, "부모님 댁")
      input.dispatchEvent(new Event("input", { bubbles: true }))
    })
    await chooseRadio(dialog, "84B")
    expect(input.value).toBe("부모님 댁")
  })
})
