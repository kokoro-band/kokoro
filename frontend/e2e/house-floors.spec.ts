import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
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
  async ({ page, request, projectIds }, testInfo) => {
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
    const narrow = testInfo.project.name === "narrow"
    const placed = changed.floors![1].furniture![0]
    await page.getByRole("button", { name: "배치", exact: true }).click()
    if (narrow) {
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
      await page.getByRole("tab", { name: "배치한 가구 1" }).click()
      await page.locator(`[data-furniture-id="${placed.id}"]`).click()
    } else {
      await page.getByRole("button", { name: "셸 체어 편집" }).click()
    }
    const menu = page.getByRole("button", {
      name: narrow ? "방 이동" : "다른 방으로 옮기기",
      exact: true,
    })
    const target = page.getByRole("menuitem", { name: "1층 거실", exact: true })
    await menu.click()
    await target.press("Escape")
    await expect(menu).toHaveAttribute("aria-expanded", "false")
    const endpoint = `/projects/${source.id}/floors`
    await page.route(
      "**" + endpoint,
      (route) => route.fulfill({ status: 503, body: "temporary" }),
      { times: 1 }
    )
    const failed = savedResponse(page, endpoint)
    await menu.click()
    await target.click()
    expect((await failed).status()).toBe(503)
    await expect(floor).toHaveAccessibleName("편집할 층: 2층")
    const unchanged = await (
      await request.get(`${apiURL}/projects/${source.id}`)
    ).json()
    expect(unchanged.furniture).toEqual([])
    expect(unchanged.floors[1].furniture).toEqual([placed])
    const moving = savedResponse(page, endpoint)
    await menu.click()
    await target.click()
    const moved = await projectResponse(await moving)
    await expect(floor).toHaveAccessibleName("편집할 층: 1층")
    expect(moved.floors![1].furniture).toEqual([])
    expect(moved.furniture).toHaveLength(1)
    expect(moved.furniture[0]).toEqual({
      ...placed,
      x: moved.furniture[0].x,
      z: moved.furniture[0].z,
    })
    const undoing = savedResponse(page, endpoint)
    await page.getByRole("button", { name: "실행 취소", exact: true }).click()
    const undone = await projectResponse(await undoing)
    expect(undone.furniture).toEqual([])
    expect(undone.floors![1].furniture).toEqual([placed])
    const redoing = savedResponse(page, endpoint)
    await page.getByRole("button", { name: "다시 실행", exact: true }).click()
    const redone = await projectResponse(await redoing)
    expect(redone.furniture).toEqual(moved.furniture)
    expect(redone.floors).toEqual(moved.floors)
    const readingMoved = savedResponse(page, `/projects/${source.id}`, "GET")
    await page.reload()
    const movedAgain = await projectResponse(await readingMoved)
    expect(movedAgain.furniture).toEqual(moved.furniture)
    expect(movedAgain.floors).toEqual(moved.floors)
    await page.getByRole("button", { name: "내역", exact: true }).click()
    await expect(page.getByLabel("집 전체 가구 견적")).toContainText(
      "집 전체 가구 1개"
    )
  }
)
