// @vitest-environment happy-dom
import { act } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import {
  flush,
  mount,
  storage,
  stubStorage,
} from "@/features/home/components/projects-test-harness"
import {
  createWorkspaceProject,
  listWorkspace,
} from "@/features/home/workspace-store"

import { createBackup } from "../backup"
import { readPreferences } from "../preferences"
import { SettingsPage } from "./SettingsPage"

let view: ReturnType<typeof mount> | null = null
beforeEach(() => stubStorage())
afterEach(() => {
  view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

async function openTab(name: string) {
  const tab = [...document.querySelectorAll<HTMLElement>('[role="tab"]')].find(
    (node) => node.textContent?.trim() === name
  )
  expect(tab, name).toBeDefined()
  await act(async () => tab!.click())
  await flush()
}

function radio(name: string) {
  return [
    ...document.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
  ].find((input) => input.closest("label")?.textContent?.includes(name))
}

describe("SettingsPage", () => {
  it("saves the display name and length unit", async () => {
    view = mount(<SettingsPage />)
    await flush()
    await view.type("표시 이름", "민섭")
    await view.click("이름 저장")
    expect(readPreferences().displayName).toBe("민섭")

    await act(async () => radio("피트·인치")!.click())
    await flush()
    expect(readPreferences().lengthUnit).toBe("ft-in")
    expect(view.text()).toContain("7′ 10½″")

    view.unmount()
    view = mount(<SettingsPage />)
    await flush()
    expect(
      document.querySelector<HTMLInputElement>('input[aria-label="표시 이름"]')
        ?.value ??
        document.querySelector<HTMLInputElement>('input[name="display-name"]')
          ?.value
    ).toBe("민섭")
    expect(radio("피트·인치")?.checked).toBe(true)
  })

  it("shows local storage use", async () => {
    await createWorkspaceProject({ name: "거실", origin: { kind: "blank" } })
    view = mount(<SettingsPage />)
    await flush()
    await openTab("저장 공간")
    expect(view.text()).toContain("로컬 프로젝트 1개")
  })

  it("restores a backup as new projects", async () => {
    await createWorkspaceProject({ name: "거실", origin: { kind: "blank" } })
    const file = new File([JSON.stringify(createBackup())], "backup.json", {
      type: "application/json",
    })
    view = mount(<SettingsPage />)
    await flush()
    await openTab("저장 공간")
    const input =
      document.querySelector<HTMLInputElement>('input[type="file"]')!
    Object.defineProperty(input, "files", { value: [file] })
    await act(async () =>
      input.dispatchEvent(new Event("change", { bubbles: true }))
    )
    await flush()
    await flush()
    expect((await listWorkspace()).projects.map((p) => p.name)).toEqual([
      "거실",
      "거실",
    ])
    expect(view.text()).toContain("프로젝트 1개를 새로 복원했어요")
  })

  it("wipes local data only after the confirmation phrase is typed", async () => {
    await createWorkspaceProject({ name: "거실", origin: { kind: "blank" } })
    storage.set("someone-else", "keep")
    view = mount(<SettingsPage />)
    await flush()
    await openTab("저장 공간")
    await view.click("모든 로컬 데이터 지우기")
    const confirm = () => view!.find("지우기", view!.dialog()!)
    expect(confirm()?.hasAttribute("disabled")).toBe(true)

    await view.type("확인 문구", "지워")
    expect(confirm()?.hasAttribute("disabled")).toBe(true)
    expect([...storage.keys()].some((key) => key.startsWith("kokoro-"))).toBe(
      true
    )

    await view.type("확인 문구", "모두 지우기")
    await view.click("지우기", view.dialog()!)
    expect([...storage.keys()]).toEqual(["someone-else"])
  })

  it("explains the app version, mode, language, and where to ask", async () => {
    view = mount(<SettingsPage />)
    await flush()
    await openTab("정보")
    expect(view.text()).toContain("현재 한국어만 지원해요.")
    expect(view.text()).toContain("로컬 데모")
    expect(view.text()).toMatch(/버전\s*\d+\.\d+\.\d+/)
    expect(
      [...document.querySelectorAll("a")].some(
        (link) =>
          link.getAttribute("href") ===
          "https://github.com/kokoro-band/kokoro/issues/new/choose"
      )
    ).toBe(true)
  })
})
