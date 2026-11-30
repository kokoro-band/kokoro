import { expect } from "@playwright/test"
import {
  addFurniture,
  createRoom,
  openFurniture,
  projectResponse,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "edits an upper floor and reopens both floors of the same home @narrow",
  async ({ page, projectIds }, testInfo) => {
    const source = await createRoom(page, (id) => projectIds.push(id))
    const floor = page.getByRole("button", { name: /편집할 층:/ })
    await floor.click()
    await page.getByRole("menuitem", { name: /층 관리/ }).click()
    const dialog = page.getByRole("dialog", { name: "층 관리" })
    await dialog.getByText("지금 층의 방 구조 복사", { exact: true }).click()
    const created = savedResponse(page, `/projects/${source.id}/floors`)
    await dialog.getByRole("button", { name: "층 추가" }).click()
    const extended = await projectResponse(await created)
    expect(extended.floors?.[1].furniture).toEqual([])
    await dialog.getByRole("button", { name: "층 관리 닫기" }).click()
    await expect(floor).toHaveAccessibleName("편집할 층: 2층")
    await openFurniture(page, testInfo.project.name === "narrow")
    const changed = await projectResponse(
      await addFurniture(page, source.id, "셸 체어")
    )
    expect(changed.furniture).toEqual(source.furniture)
    expect(changed.room).toEqual(source.room)
    expect(changed.floors?.[1].furniture).toMatchObject([
      { catalogId: "chair-shell" },
    ])
    const reading = savedResponse(page, `/projects/${source.id}`, "GET")
    await page.reload()
    const restored = await projectResponse(await reading)
    expect(restored.floors).toEqual(changed.floors)
    await expect(floor).toHaveAccessibleName("편집할 층: 1층")
    await floor.click()
    await page.getByRole("menuitem", { name: /2층/ }).click()
    await expect(floor).toHaveAccessibleName("편집할 층: 2층")
  }
)
