import { expect } from "@playwright/test"
import { suite } from "./helpers"

suite(
  "the phone menu holds keyboard focus until it closes",
  async ({ page }, info) => {
    info.skip(info.project.name !== "narrow", "the menu is a panel on phones")
    await page.goto("/#/projects")
    const open = page.getByRole("button", { name: "메뉴 열기", exact: true })
    await open.focus()
    await page.keyboard.press("Enter")
    const menu = page.locator(".home-drawer")
    await expect(menu).toBeVisible()
    const insideMenu = () =>
      page.evaluate(() =>
        Boolean(document.activeElement?.closest(".home-drawer"))
      )
    await expect.poll(insideMenu).toBe(true)
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab")
      expect(await insideMenu()).toBe(true)
    }
    await page.keyboard.press("Escape")
    await expect(menu).toBeHidden()
    await expect(open).toBeFocused()

    await open.click()
    await page.getByRole("link", { name: "코코로 홈" }).first().click()
    await expect(menu).toBeHidden()
    await expect(page).toHaveURL(/#\/$/)
  }
)
