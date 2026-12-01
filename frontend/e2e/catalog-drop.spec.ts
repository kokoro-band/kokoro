import { expect } from "@playwright/test"
import {
  createRoom,
  openFurniture,
  projectResponse,
  savedResponse,
  suite,
} from "./helpers"
import { apiURL } from "../playwright.config"

suite(
  "places a catalogue chair from the library and restores it in another view @narrow",
  async ({ page, request, projectIds }, info) => {
    const initial = await createRoom(page, (id) => projectIds.push(id))
    const narrow = info.project.name === "narrow"
    await page.getByLabel("보기 방식").getByText("2D", { exact: true }).click()
    await openFurniture(page, narrow)
    const chair = page.getByRole("button", {
      name: "셸 체어 거실에 놓기",
      exact: true,
    })
    await expect(chair).toHaveAttribute("draggable", String(!narrow))
    const layoutPath = `/projects/${initial.id}/layout`
    const saved = savedResponse(page, layoutPath)
    if (narrow) await chair.click()
    else await chair.dragTo(page.locator(".room-renderer canvas"))
    const placed = await projectResponse(await saved)
    expect(placed.furniture).toHaveLength(1)
    expect(placed.furniture[0].catalogId).toBe("chair-shell")
    const undone = savedResponse(page, layoutPath)
    await page.getByRole("button", { name: "실행 취소", exact: true }).click()
    expect((await projectResponse(await undone)).furniture).toHaveLength(0)
    const redone = savedResponse(page, layoutPath)
    await page.getByRole("button", { name: "다시 실행", exact: true }).click()
    expect((await projectResponse(await redone)).furniture).toEqual(
      placed.furniture
    )
    await page.getByLabel("보기 방식").getByText("3D", { exact: true }).click()
    const restored = savedResponse(page, `/projects/${initial.id}`, "GET")
    await page.reload()
    expect((await projectResponse(await restored)).furniture).toEqual(
      placed.furniture
    )
    expect(
      (await (await request.get(`${apiURL}/projects/${initial.id}`)).json())
        .furniture
    ).toEqual(placed.furniture)
  }
)
