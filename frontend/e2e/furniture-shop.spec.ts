import { expect } from "@playwright/test"
import {
  createRoom,
  projectResponse,
  savedResponse,
  suite,
  summary,
} from "./helpers"

suite(
  "adds a furniture shop result twice to a room then restores the estimate after undo @narrow",
  async ({ page, projectIds }) => {
    const home = await createRoom(page, (id) => projectIds.push(id))
    await page.getByRole("button", { name: "가구 상품", exact: true }).click()
    const shop = page.getByRole("region", { name: "가구 상품" })
    const search = shop.getByRole("searchbox", { name: "상품 검색" })
    await search.fill("19240788")
    await expect(shop.getByRole("listitem")).toHaveCount(1)
    const add = shop.getByRole("button", {
      name: "포엥 암체어 라이트베이지 추가",
    })
    await add.click()
    const room = shop.getByRole("combobox", { name: "배치할 방" })
    await expect(room).toBeFocused()
    await room.selectOption({ label: "거실" })
    for (const count of [1, 2]) {
      const write = savedResponse(page, `/projects/${home.id}/layout`)
      await add.click()
      const saved = await projectResponse(await write)
      expect(saved.furniture).toHaveLength(count)
      expect(new Set(saved.furniture.map((row) => row.id)).size).toBe(count)
      expect(
        saved.furniture.every((row) => row.catalogId === "ikea-19240788")
      ).toBe(true)
    }
    await expect(search).toHaveValue("19240788")
    const write = savedResponse(page, `/projects/${home.id}/layout`)
    await shop.getByRole("button", { name: "실행 취소" }).click()
    const saved = await projectResponse(await write)
    expect(saved.furniture).toHaveLength(1)
    await shop
      .getByRole("button", { name: "배치 화면", exact: true })
      .press("Enter")
    await expect(
      page.getByRole("radio", { name: "3D", exact: true })
    ).toBeFocused()
    await page
      .getByRole("button", { name: "가구 상품", exact: true })
      .press("Enter")
    const arrange = page
      .getByRole("navigation", { name: "작업 화면" })
      .getByRole("button", { name: "배치", exact: true })
    await arrange.press("Enter")
    await expect(arrange).toBeFocused()
    await summary(page, saved, ["포엥 암체어 라이트베이지"])
    await expect(page.getByRole("main")).toContainText("₩99,900")
  }
)
