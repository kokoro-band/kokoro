// @vitest-environment happy-dom
import { act, useEffect } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test"

import { HomeShell } from "@/features/home/components/HomeShell"
import {
  flush,
  mount,
  stubStorage,
} from "@/features/home/components/projects-test-harness"
import {
  useWorkspaceActions,
  type WorkspaceActions,
} from "@/features/home/workspace-queries"
import { createWorkspaceProject } from "@/features/home/workspace-store"
import { parseRoute } from "@/lib/hash-route"

import { readActivity, recordActivity } from "../activity-log"

let view: ReturnType<typeof mount> | null = null
beforeEach(() => {
  stubStorage()
  history.replaceState(null, "", "#/")
})
afterEach(() => {
  view?.unmount()
  view = null
  vi.unstubAllGlobals()
})

function bell() {
  return document.querySelector<HTMLButtonElement>("button.activity-bell")
}

async function openShell() {
  view = mount(
    <HomeShell route={parseRoute("#/")}>
      <h1>홈</h1>
    </HomeShell>
  )
  await flush()
  return view
}

describe("activity bell", () => {
  it("shows an honest empty state", async () => {
    const shell = await openShell()
    expect(bell()?.getAttribute("aria-label")).toBe("알림")
    await act(async () => bell()!.click())
    await flush()
    expect(shell.text()).toContain("아직 알림이 없어요.")
  })

  it("counts unread entries, links to the project, and marks all read", async () => {
    recordActivity({
      kind: "create",
      projectId: "p-1",
      projectName: "거실",
      message: "‘거실’ 프로젝트를 만들었어요.",
    })
    recordActivity({
      kind: "trash",
      message: "프로젝트를 휴지통으로 옮겼어요.",
    })
    const shell = await openShell()
    expect(bell()?.getAttribute("aria-label")).toBe("알림, 읽지 않은 알림 2개")
    expect(bell()?.textContent).toContain("2")

    await act(async () => bell()!.click())
    await flush()
    await shell.click("모두 읽음")
    expect(readActivity().unread).toBe(0)
    expect(bell()?.getAttribute("aria-label")).toBe("알림")

    await act(async () => bell()!.click())
    await flush()
    const item = [
      ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    ].find((node) => node.textContent?.includes("거실"))
    expect(item).toBeDefined()
    await act(async () => item!.click())
    await flush()
    expect(window.location.hash).toBe("#/project/p-1")
  })

  it("records workspace actions such as rename and trash", async () => {
    const project = await createWorkspaceProject({
      name: "거실",
      origin: { kind: "blank" },
    })
    const probe: { actions?: WorkspaceActions } = {}
    function Probe() {
      const actions = useWorkspaceActions()
      useEffect(() => {
        probe.actions = actions
      })
      return null
    }
    view = mount(<Probe />)
    await flush()

    await act(async () => {
      await probe.actions!.renameProject(project.id, "큰 거실")
      await probe.actions!.trashProject(project.id)
    })
    const entries = readActivity().entries
    expect(entries.map((entry) => entry.kind)).toEqual(["trash", "rename"])
    expect(entries[1]).toMatchObject({
      projectId: project.id,
      projectName: "큰 거실",
    })
    expect(entries[0].projectName).toBe("큰 거실")
  })
})
