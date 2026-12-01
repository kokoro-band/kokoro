import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import {
  addFurniture,
  createRoom,
  openFurniture,
  projectResponse,
  reloadProject,
  suite,
} from "./helpers"

suite(
  "hides a placed chair from this browser and reopens it without editing the saved project @narrow",
  async ({ page, request, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const source = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, mobile)
    const placed = await projectResponse(
      await addFurniture(page, source.id, "셸 체어")
    )
    if (mobile)
      await page.getByRole("button", { name: "편집 보기에서 숨기기" }).click()
    else
      await page
        .getByRole("group", { name: "선택 가구 도구" })
        .getByRole("button", { name: "선택 가구 숨기기" })
        .press("Space")
    const show = page.getByRole("button", { name: "셸 체어 다시 표시" })
    await expect(show).toBeVisible()
    await reloadProject(page, placed)
    if (mobile)
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
    await page.getByRole("button", { name: "숨긴 가구 1개 보기" }).click()
    await expect(show).toBeVisible()
    await show.click()
    await expect(show).toHaveCount(0)
    const saved = await (
      await request.get(apiURL + "/projects/" + placed.id)
    ).json()
    expect(saved.revision).toBe(placed.revision)
    expect(saved.furniture).toEqual(placed.furniture)
    if (mobile)
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "닫기", exact: true })
        .click()
    await page.getByRole("button", { name: "내역", exact: true }).click()
    await expect(page.getByRole("main")).toContainText("셸 체어")
  }
)
