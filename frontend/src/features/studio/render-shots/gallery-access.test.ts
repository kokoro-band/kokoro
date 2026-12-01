import { beforeEach, expect, it, vi } from "vite-plus/test"
import { galleryProjects } from "./gallery-access"

const deps = vi.hoisted(() => ({
  server: true,
  request: vi.fn(),
  getProject: vi.fn(),
}))
vi.mock("@/lib/http-client", () => ({ request: deps.request }))
vi.mock("../project-api", () => ({
  get isServerMode() {
    return deps.server
  },
  getProject: deps.getProject,
}))
beforeEach(() => {
  deps.server = true
  deps.request.mockReset()
  deps.getProject.mockReset()
})
it("refreshes the server's project scope when a different user signs in", async () => {
  deps.request
    .mockResolvedValueOnce([{ id: "first" }, { id: "shared" }])
    .mockResolvedValueOnce([{ id: "second" }])
  expect(await galleryProjects("first")).toEqual(new Set(["first", "shared"]))
  expect(await galleryProjects("second")).toEqual(new Set(["second"]))
})
it("only the verified current project is available if the list cannot be read", async () => {
  deps.request.mockRejectedValue(new Error("unavailable"))
  deps.getProject
    .mockResolvedValueOnce({ id: "active" })
    .mockRejectedValueOnce(new Error("not available"))
  expect(await galleryProjects("active")).toEqual(new Set(["active"]))
  expect(await galleryProjects("previous")).toEqual(new Set())
})
it("does not assume that a project is still accessible when the server returns an empty list", async () => {
  deps.request.mockResolvedValue([])
  expect(await galleryProjects("previous")).toEqual(new Set())
  expect(deps.getProject).not.toHaveBeenCalled()
})
it("keeps the offline local gallery independent of server access", async () => {
  deps.server = false
  expect(await galleryProjects("local")).toBeNull()
  expect(deps.request).not.toHaveBeenCalled()
})
