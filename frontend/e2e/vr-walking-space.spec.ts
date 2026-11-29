import { expect, test } from "@playwright/test"
import starter from "../../docs/contracts/starter-home.json" with { type: "json" }

test("a full starting room explains the next step and a different room permits VR entry @narrow", async ({
  page,
}) => {
  const room = starter.room.rooms.find((room) => room.name === "안방")!
  const xs = room.polygon.map(([x]) => x),
    zs = room.polygon.map(([, z]) => z)
  const width = Math.max(...xs) - Math.min(...xs),
    depth = Math.max(...zs) - Math.min(...zs)
  const block = {
    id: "block",
    catalogId: "custom-box",
    name: "방을 채운 가구",
    category: "기타",
    x: Math.min(...xs) + width / 2,
    z: Math.min(...zs) + depth / 2,
    rotation: 0,
    color: "#888888",
    size: { width, depth, height: 1 },
  }
  const fixture = {
    ...starter,
    furniture: [block],
    dimensions: { ...starter.room.bounds, height: starter.room.wallHeight },
    updatedAt: "2026-01-01T00:00:00Z",
    floorPlan: {
      fileName: "",
      size: 0,
      status: "EMPTY",
      progress: 0,
      uploadedAt: null,
    },
  }
  await page.addInitScript((project) => {
    localStorage.setItem("kokoro-remodel-project-v1", JSON.stringify(project))
    Object.defineProperty(navigator, "xr", {
      configurable: true,
      value: Object.assign(new EventTarget(), {
        isSessionSupported: async () => true,
        requestSession: async () => {
          throw new DOMException("Cancelled", "NotAllowedError")
        },
      }),
    })
  }, fixture)
  await page.route("**/projects/living-room-01", async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      response,
      json: { ...(await response.json()), furniture: [block] },
    })
  })
  await page.goto("/")
  await page.getByRole("button", { name: "배치", exact: true }).click()
  await page.getByRole("radio", { name: "VR", exact: true }).click()
  const entry = page.getByRole("region", { name: "VR 둘러보기" })
  const rooms = entry.getByText("시작할 방 바꾸기", { exact: true })
  await rooms.click()
  await entry.getByRole("button", { name: /^안방 들어가기/ }).click()
  await expect(entry.getByRole("status")).toContainText("걸을 공간이 없어요")
  await expect(
    entry.getByRole("button", { name: "VR로 들어가기" })
  ).toHaveCount(0)
  await entry.getByRole("button", { name: "다시 확인", exact: true }).click()
  await expect(entry.getByRole("status")).toContainText("다른 방을 선택")
  await entry.getByRole("button", { name: /^거실 들어가기/ }).click()
  await entry.getByRole("button", { name: "VR로 들어가기" }).click()
  await expect(entry.getByRole("status")).toContainText("권한을 허용")
  await entry.getByRole("button", { name: "3D로 돌아가기" }).click()
  await expect(
    page.getByRole("combobox", { name: "3D 카메라 시점" })
  ).toHaveValue("orbit")
})
