import { expect } from "@playwright/test"
import {
  createRoom,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "applies a dragged floor finish and restores its estimate after reload @narrow",
  async ({ page, projectIds }, info) => {
    const project = await createRoom(page, (id) => projectIds.push(id))
    const narrow = info.project.name === "narrow"
    await page.getByLabel("보기 방식").getByText("2D", { exact: true }).click()
    if (narrow)
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
    await page.getByRole("tab", { name: "마감재", exact: true }).click()
    const walnut = page.getByRole("button", { name: "월넛 마루", exact: true })
    await expect(walnut).toHaveAttribute("draggable", String(!narrow))
    const saving = savedResponse(page, `/projects/${project.id}/room`)
    if (narrow) await walnut.click()
    else await walnut.dragTo(page.locator(".room-renderer canvas"))
    const applied = await projectResponse(await saving)
    expect(applied.room?.rooms[0].floorFinish).toBe("walnut")
    await reloadProject(page, applied)
    await page.getByRole("button", { name: "내역", exact: true }).click()
    const estimate = page.getByRole("region", { name: "마감재 예제 견적" })
    await estimate.locator("summary").first().click()
    await expect(estimate).toContainText("월넛 마루")
  }
)

suite(
  "restores the selected ceiling paint and quote after reopening @narrow",
  async ({ page, projectIds }, info) => {
    const original = await createRoom(page, (id) => projectIds.push(id))
    if (info.project.name === "narrow")
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
    await page.getByRole("tab", { name: "마감재", exact: true }).click()
    const update = async (action: () => Promise<void>) => {
      const saving = savedResponse(page, `/projects/${original.id}/room`)
      await action()
      return projectResponse(await saving)
    }
    const painted = await update(() =>
      page
        .getByRole("button", { name: "미스트 그린 도장", exact: true })
        .click()
    )
    expect(painted.room?.rooms[0].ceilingFinish).toBe("ceiling-mist")
    if (info.project.name === "narrow") await page.keyboard.press("Escape")
    const reverted = await update(() =>
      page.getByRole("button", { name: "실행 취소", exact: true }).click()
    )
    expect(reverted.room?.rooms[0].ceilingFinish).toBeFalsy()
    const restored = await update(() =>
      page.getByRole("button", { name: "다시 실행", exact: true }).click()
    )
    await reloadProject(page, restored)
    await page.getByRole("button", { name: "내역", exact: true }).click()
    const estimate = page.getByRole("region", { name: "마감재 예제 견적" })
    await estimate.locator("summary").first().click()
    await expect(estimate).toContainText("미스트 그린 도장")
    await expect(estimate).toContainText("천장")
  }
)
