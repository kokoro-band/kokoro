import { expect, test, type Locator } from "@playwright/test"
import starter from "../../docs/contracts/starter-home.json" with { type: "json" }
import type { Project } from "../src/features/studio/types"

function withoutHeadset() {
  Object.defineProperty(navigator, "xr", {
    value: undefined,
    configurable: true,
  })
}

test("VR entry controls and starting rooms remain reachable in a short viewport @narrow", async ({
  page,
}, info) => {
  await page.addInitScript(withoutHeadset)
  const desktop = info.project.name === "desktop"
  await page.setViewportSize(
    desktop ? { width: 844, height: 390 } : { width: 667, height: 375 }
  )
  const loading = page.waitForResponse((response) =>
    response.url().endsWith("/projects/living-room-01")
  )
  await page.goto("./")
  const project = (await (await loading).json()) as Project
  expect(project.name).toBe(starter.name)
  expect(project.room).toMatchObject(starter.room)
  expect(project.furniture).toMatchObject(starter.furniture)
  await page.getByRole("radio", { name: "VR", exact: true }).click()
  const entry = page.getByRole("region", { name: "VR 둘러보기" })
  const guide = entry.getByText("3D 걷기 조작법", { exact: true })
  if (!desktop) {
    await expect(guide).toBeInViewport()
    await expect(
      entry.getByRole("button", { name: "3D로 걸어보기" })
    ).toBeInViewport({ ratio: 0.95 })
  }
  await expect(entry.getByText("방향키", { exact: false })).toBeVisible()
  await guide.click()
  await expect(entry.getByText("방향키", { exact: false })).toBeHidden()
  if (desktop) {
    await page.getByRole("button", { name: "전체 화면으로 보기" }).click()
    await expect(
      page.getByRole("button", { name: "전체 화면 끝내기" })
    ).toBeVisible()
  }
  await entry.getByText("시작할 방 바꾸기", { exact: true }).click()
  await entry.getByRole("button", { name: /^안방 들어가기/ }).click()
  await expect(entry.getByText("안방에서 시작해요.")).toBeVisible()
  if (desktop) {
    await page.getByRole("button", { name: "전체 화면 끝내기" }).click()
    await expect(
      page.getByRole("button", { name: "전체 화면으로 보기" })
    ).toBeVisible()
    await page.setViewportSize({ width: 1440, height: 900 })
    await page
      .getByRole("radio", { name: "3D", exact: true })
      .click({ trial: true })
  }
  await entry.getByRole("button", { name: "3D로 돌아가기" }).click()
  await expect(
    page.getByRole("radio", { name: "3D", exact: true })
  ).toBeChecked()
  await expect(
    page.getByRole("navigation", { name: "공간 보기" })
  ).toContainText("안방")
  await page.getByRole("radio", { name: "VR", exact: true }).click()
  await expect(guide).toBeVisible()
  await expect(entry.getByText("방향키", { exact: false })).toBeHidden()
})

test("the starting room map highlights a tiled room and restores its finish on leaving @narrow", async ({
  page,
}) => {
  await page.goto("./")
  await page.getByRole("radio", { name: "VR", exact: true }).click()
  const entry = page.getByRole("region", { name: "VR 둘러보기" })
  await entry.getByText("시작할 방 바꾸기", { exact: true }).click()
  const bedroom = entry.getByRole("button", { name: /^안방 들어가기/ })
  const bath = entry.getByRole("button", { name: /^화장실 들어가기/ })
  const fill = (room: Locator) =>
    room.evaluate(async (element) => {
      await Promise.all(
        element.getAnimations().map((motion) => motion.finished)
      )
      return getComputedStyle(element).fill
    })
  const tile = await fill(bath)
  await bedroom.press("Enter")
  await expect(entry).toContainText("안방에서 시작해요.")
  const active = await fill(bedroom)
  expect(active).not.toBe(tile)

  await bath.click()
  await expect(entry).toContainText("화장실에서 시작해요.")
  await expect(bath).toHaveCSS("fill", active)
  await expect(bath).toHaveAttribute("aria-current", "location")
  await expect(bedroom).not.toHaveAttribute("aria-current", "location")

  await bedroom.press("Space")
  await expect(entry).toContainText("안방에서 시작해요.")
  await page.mouse.move(0, 0)
  await expect(bath).toHaveCSS("fill", tile)
  await expect(bedroom).toHaveAttribute("aria-current", "location")
  await expect(bath).not.toHaveAttribute("aria-current", "location")
})

test("walks straight from an unsupported VR start card in the selected room @narrow", async ({
  page,
}, info) => {
  await page.addInitScript(withoutHeadset)
  await page.goto("./")
  await page.getByRole("radio", { name: "VR", exact: true }).click()
  const entry = page.getByRole("region", { name: "VR 둘러보기" })
  const walkHelp = entry.getByText(/방향키.*걷기 버튼/)
  await expect(walkHelp).toBeVisible()
  await expect(entry.getByText("컨트롤러 조작법")).toHaveCount(0)
  if (info.project.name === "narrow") {
    await entry.getByText("시작할 방 바꾸기", { exact: true }).click()
    await entry.getByRole("button", { name: /^안방 들어가기/ }).click()
    await expect(entry).toContainText("안방에서 시작해요.")
  }
  await entry.getByRole("button", { name: "3D로 걸어보기" }).click()
  const view = page.getByRole("group", { name: "걷기 영역" })
  await expect(view).toBeFocused()
  await expect(
    page.getByRole("radio", { name: "3D", exact: true })
  ).toBeChecked()
  const camera = page.getByRole("combobox", { name: "3D 카메라 시점" })
  await expect(camera).toHaveValue("walk")
  if (info.project.name === "narrow")
    await expect(
      page.getByRole("navigation", { name: "공간 보기" })
    ).toContainText("안방")
  await page.getByRole("button", { name: "앞으로 걷기" }).click()
  await view.press("Escape")
  await expect(camera).toHaveValue("orbit")
  await page.reload()
  await page.getByRole("radio", { name: "VR", exact: true }).click()
  await expect(entry.getByText("3D 걷기 조작법", { exact: true })).toBeVisible()
  await expect(walkHelp).toBeHidden()
  await entry.getByText("3D 걷기 조작법", { exact: true }).press("Enter")
  await expect(walkHelp).toBeVisible()
})
