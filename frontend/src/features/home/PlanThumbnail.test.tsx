// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, describe, expect, it, vi } from "vite-plus/test"
import { sampleProject } from "@/features/studio/data"
import { sampleRoom } from "@/features/studio/sample-room"
import { PlanThumbnail } from "./PlanThumbnail"

function render(
  room: typeof sampleProject.room,
  furniture = sampleProject.furniture
) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const container = document.createElement("div")
  const root = createRoot(container)
  act(() =>
    root.render(<PlanThumbnail room={room} furniture={furniture} size={200} />)
  )
  return { container, unmount: () => act(() => root.unmount()) }
}

afterEach(() => vi.unstubAllGlobals())

describe("PlanThumbnail", () => {
  it("renders an accessible plan with one polygon per room and one rotated rectangle per item", () => {
    const { container, unmount } = render(sampleRoom)
    try {
      const svg = container.querySelector('svg[role="img"]')!
      expect(svg.getAttribute("aria-label")).toEqual(
        expect.stringContaining(`${sampleRoom.rooms.length}개 공간 도면`)
      )
      expect(svg.querySelectorAll("polygon")).toHaveLength(
        sampleRoom.rooms.length
      )
      expect(svg.querySelectorAll("rect[transform]")).toHaveLength(
        sampleProject.furniture.length
      )
      expect(
        svg.querySelector('rect[transform^="rotate(25 "]')?.getAttribute("fill")
      ).toBe(sampleProject.furniture[2].color)
      expect(svg.querySelector("path[d*=' A ']")).not.toBeNull()
    } finally {
      unmount()
    }
  })

  it("shows a dashed outline when structure is missing", () => {
    const { container, unmount } = render(undefined, [])
    try {
      expect(
        container.querySelector(
          'svg[aria-label="구조가 아직 없는 프로젝트"] rect[stroke-dasharray]'
        )
      ).not.toBeNull()
    } finally {
      unmount()
    }
  })
})
