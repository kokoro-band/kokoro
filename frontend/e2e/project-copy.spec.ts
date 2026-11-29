import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import type { Project } from "../src/features/studio/types"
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
  "copies a furnished project from the menu and reopens its original",
  async ({ page, request, projectIds }) => {
    const source = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, false)
    const furnished = await projectResponse(
      await addFurniture(page, source.id, "셸 체어")
    )
    const menu = page.getByRole("button", { name: /프로젝트 메뉴$/ })
    await menu.click()
    await page
      .getByRole("menuitem", { name: "사본 만들기", exact: true })
      .click()
    const dialog = page.getByRole("dialog")
    const copyName = source.name + " 사본"
    await dialog.getByRole("textbox").fill(copyName)
    const publishing = savedResponse(
      page,
      `/projects/${source.id}/duplicate`,
      "POST"
    )
    await dialog
      .getByRole("button", { name: "사본 만들기", exact: true })
      .click()
    const response = await publishing
    expect(response.status()).toBe(201)
    const duplicate: Project = await response.json()
    projectIds.push(duplicate.id)
    expect(duplicate.id).not.toBe(source.id)
    expect(duplicate.furniture).toEqual(furnished.furniture)
    expect(duplicate.room).toEqual(furnished.room)
    await reloadProject(page, duplicate)
    await menu.click()
    await page
      .getByRole("menuitem", { name: "내 프로젝트", exact: true })
      .click()
    await dialog
      .getByRole("button")
      .filter({ has: page.getByText(source.name, { exact: true }) })
      .click()
    await expect(menu).toHaveAccessibleName(source.name + " 프로젝트 메뉴")
    const original = await request.get(`${apiURL}/projects/${source.id}`)
    expect(await original.json()).toMatchObject({
      name: source.name,
      revision: furnished.revision,
      furniture: furnished.furniture,
    })
  }
)
