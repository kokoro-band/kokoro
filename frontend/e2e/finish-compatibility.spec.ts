import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import {
  createRoom,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "이전 도면의 강마루 월넛 단가와 벽 편집을 재접속 후에도 유지한다 @narrow",
  async ({ page, request, projectIds }, info) => {
    const original = await createRoom(page, (id) => projectIds.push(id))
    const model = original.room!
    const room = {
      ...model,
      rooms: model.rooms.map((r) => ({
        ...r,
        finish: { floor: "walnut-plank" },
      })),
    }
    const seeded = await request.put(`${apiURL}/projects/${original.id}/room`, {
      data: { room, expectedRevision: original.revision },
    })
    expect(seeded.status()).toBe(200)
    await reloadProject(page, await seeded.json())
    if (info.project.name === "narrow")
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
    await page.getByRole("tab", { name: "마감재" }).click()
    await expect(
      page.getByRole("button", { name: "강마루 월넛 ㎡당 ₩92,000" })
    ).toHaveAttribute("aria-pressed", "true")
    const saving = savedResponse(page, `/projects/${original.id}/room`)
    await page
      .getByRole("button", { name: "세이지 페인트", exact: true })
      .click()
    const changed = await projectResponse(await saving)
    expect(changed.room!.rooms[0]).toMatchObject({
      finish: { floor: "walnut-plank" },
      wallFinish: "sage",
    })
    await reloadProject(page, changed)
    await page.getByRole("button", { name: "내역", exact: true }).click()
    const estimate = page.getByRole("region", { name: "마감재 예제 견적" })
    await estimate.locator("summary").first().click()
    await expect(estimate).toContainText("강마루 월넛")
    await expect(estimate).toContainText("세이지 페인트")
    const points = room.rooms[0].polygon
    const doubleArea = points.reduce((sum, [x, z], i) => {
      const next = points[(i + 1) % points.length]
      return sum + x * next[1] - next[0] * z
    }, 0)
    const expected = (Math.round(Math.abs(doubleArea) * 50) / 100) * 92000
    await expect(estimate).toContainText(`₩${expected.toLocaleString("ko-KR")}`)
  }
)
