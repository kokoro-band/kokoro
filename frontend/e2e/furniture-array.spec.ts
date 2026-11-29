import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import {
  suite,
  createRoom,
  openFurniture,
  addFurniture,
  savedResponse,
  projectResponse,
  reloadProject,
} from "./helpers"

suite(
  "@narrow a furniture array saves exact gaps and all copies in one reversible edit",
  async ({ page, request, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const project = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, mobile)
    const single = await projectResponse(
      await addFurniture(page, project.id, "셸 체어")
    )
    const [source] = single.furniture
    const path = "/projects/" + project.id + "/layout"
    const arrayButton = page.getByRole("button", {
      name: "배열 배치",
      exact: true,
    })
    await arrayButton.click()
    const form = page.getByRole("form", { name: "가구 배열 배치" })
    await form.getByLabel("추가할 개수").fill("200")
    await form.getByRole("button", { name: "배열 적용" }).click()
    await expect(form.getByRole("alert")).toContainText("최대 200개")
    await form.getByRole("button", { name: "배열 취소" }).click()
    const afterCancel = await (
      await request.get(apiURL + "/projects/" + project.id)
    ).json()
    expect(afterCancel.revision).toBe(single.revision)
    expect(afterCancel.furniture).toEqual(single.furniture)

    await arrayButton.click()
    await form.getByLabel("추가할 개수").fill("3")
    await form.getByLabel("도면 기준 방향").selectOption("down")
    await form.getByLabel("가구 사이 여백 (cm)").fill("18")
    const writing = savedResponse(page, path)
    await form.getByRole("button", { name: "배열 적용" }).click()
    const result = await projectResponse(await writing)
    expect(result.revision).toBe(single.revision! + 1)
    expect(new Set(result.furniture.map((item) => item.id)).size).toBe(4)
    for (const [index, item] of result.furniture.entries()) {
      expect(item.z).toBeCloseTo(source.z + index * (0.65 + 0.18))
      expect({ ...item, id: source.id, z: source.z }).toEqual(source)
    }
    if (mobile)
      await page
        .locator(".mobile-sheet")
        .getByRole("button", { name: "닫기", exact: true })
        .click()
    const undo = savedResponse(page, path)
    await page.getByRole("button", { name: "실행 취소", exact: true }).click()
    expect((await projectResponse(await undo)).furniture).toEqual(
      single.furniture
    )
    const redo = savedResponse(page, path)
    await page.getByRole("button", { name: "다시 실행", exact: true }).click()
    const final = await projectResponse(await redo)
    expect(final.furniture).toEqual(result.furniture)
    if (mobile) {
      await reloadProject(page, final)
      return
    }

    const deselect = page.getByRole("button", {
      name: "선택 해제",
      exact: true,
    })
    if (await deselect.isVisible()) await deselect.click()
    const shortcuts = page.getByRole("group", { name: "편집할 가구" })
    const fourth = shortcuts.getByRole("button", { name: "셸 체어 4번 편집" })
    await expect(fourth).toHaveCount(0)
    await shortcuts.getByRole("button", { name: "가구 4개 모두 보기" }).click()
    await fourth.click()
    const horizontal = page.getByRole("textbox", { name: "가로", exact: true })
    await horizontal.fill("1.5")
    const moving = savedResponse(page, path)
    await horizontal.press("Enter")
    const moved = await projectResponse(await moving)
    expect(moved.furniture).toEqual([
      ...result.furniture.slice(0, 3),
      { ...result.furniture[3], x: 1.5 },
    ])
    await reloadProject(page, moved)
  }
)
