// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, expect, it, vi } from "vite-plus/test"
import { buildRoomModel, createDraft } from "../room-builder"
import type { RoomDraft } from "../room-builder"
import type { RoomModel } from "../types"
import { StructureWorkspace } from "./StructureView"

vi.mock("./PlanImport", () => ({
  PlanImport: (props: {
    onImport: (draft: RoomDraft, areaPyeong: number) => void
  }) => (
    <button type="button" onClick={() => props.onImport(createDraft(30), 30)}>
      가져오기 결과
    </button>
  ),
}))

const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach((cleanup) => cleanup())
  vi.unstubAllGlobals()
})

it("keeps the floor height for a plan imported from an image", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  // The menu opens the import dialog on the next frame, after it restores focus.
  const frames: FrameRequestCallback[] = []
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.push(callback)
    return frames.length
  })
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(() => {
    act(() => root.unmount())
    container.remove()
  })
  const apply = vi.fn<(model: RoomModel) => void>()
  const room = buildRoomModel({ ...createDraft(20), wallHeight: 3.2 })
  act(() =>
    root.render(
      <SnackbarProvider>
        <StructureWorkspace
          draftKey="saved"
          room={room}
          wallHeight={3.2}
          active
          saving={false}
          onApply={apply}
          onDirtyChange={() => {}}
        />
      </SnackbarProvider>
    )
  )
  const button = (name: string) =>
    [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (item) =>
        (item.getAttribute("aria-label") ?? item.textContent?.trim()) === name
    )
  act(() => button("새로 시작")?.click())
  const item = [
    ...document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
  ].find((node) => node.textContent?.includes("도면 이미지로 시작"))
  act(() => item?.click())
  act(() => frames.splice(0).forEach((frame) => frame(0)))
  act(() => button("가져오기 결과")?.click())
  act(() => button("구조 저장")?.click())
  expect(apply).toHaveBeenCalled()
  expect(apply.mock.calls.at(-1)?.[0].wallHeight).toBe(3.2)
})
