import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import {
  addFurniture,
  createRoom,
  openFurniture,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "a furniture lock survives reopening and only an explicit unlock allows edits @narrow",
  async ({ page, request, projectIds }, info) => {
    const narrow = info.project.name === "narrow"
    const room = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, narrow)
    const placed = await projectResponse(
      await addFurniture(page, room.id, "셸 체어")
    )
    const before = placed.furniture[0]
    const path = `/projects/${room.id}/layout`
    const locking = savedResponse(page, path)
    await page.getByRole("button", { name: "위치 잠금", exact: true }).click()
    const locked = await projectResponse(await locking)
    expect(locked.furniture[0]).toEqual({ ...before, locked: true })

    await reloadProject(page, locked)
    if (narrow) {
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
      await page.getByRole("tab", { name: "배치한 가구 1" }).click()
      await page.locator(`[data-furniture-id="${before.id}"]`).click()
      await expect(
        page.getByRole("button", { name: "90도 돌리기" })
      ).toBeDisabled()
      await page.getByRole("button", { name: "셸 체어 자세히" }).click()
    } else {
      await page.getByRole("button", { name: "셸 체어 편집" }).click()
      const rotate = page.getByRole("button", { name: "선택 가구 90도 회전" })
      await expect(rotate).toBeDisabled()
      await expect(rotate).toHaveCSS("cursor", "default")
      await page.keyboard.press("r")
      await page.keyboard.press("ArrowRight")
      await page.keyboard.press("Delete")
    }
    await expect(
      page.getByRole("button", { name: "가구 빼기", exact: true })
    ).toBeDisabled()
    await expect(page.getByRole("slider", { name: "가구 방향" })).toHaveCount(0)
    await page.screenshot({ path: info.outputPath("locked-furniture.png") })
    const read = await request.get(`${apiURL}/projects/${room.id}`)
    expect(read.ok()).toBe(true)
    expect(await read.json()).toMatchObject({
      revision: locked.revision,
      furniture: locked.furniture,
    })

    const unlocking = savedResponse(page, path)
    await page
      .getByRole("button", { name: "위치 잠금 해제", exact: true })
      .click()
    const unlocked = await projectResponse(await unlocking)
    expect(unlocked.furniture[0]).toEqual({ ...before, locked: false })
    const editing = savedResponse(page, path)
    await page.getByRole("slider", { name: "가구 방향" }).press("ArrowRight")
    const rotated = await projectResponse(await editing)
    expect(rotated.furniture[0]).toEqual({
      ...before,
      locked: false,
      rotation: before.rotation + 15,
    })
    await reloadProject(page, rotated)
  }
)
