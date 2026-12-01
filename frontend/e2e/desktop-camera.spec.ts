import { readFile } from "node:fs/promises"
import process from "node:process"
import { expect } from "@playwright/test"
import { createRoom, suite } from "./helpers"

suite(
  "walk, photograph the current view and return to editing @narrow",
  async ({ page, projectIds }) => {
    if (process.env.KOKORO_E2E_API)
      await createRoom(page, (id) => projectIds.push(id))
    else await page.goto("/")
    const camera = page.getByRole("combobox", { name: "3D 카메라 시점" })
    const mode = page.getByLabel("보기 방식")
    const roomNames = page.getByRole("checkbox", {
      name: "방 이름 표시",
      exact: true,
    })
    const overviewNames = page.getByRole("checkbox", {
      name: "전체 집 방 이름 표시",
      exact: true,
    })
    await mode.getByText("3D", { exact: true }).click()
    await expect(overviewNames).toBeChecked()
    await overviewNames.focus()
    await overviewNames.press("Space")
    await expect(overviewNames).not.toBeChecked()
    await page.reload()
    await expect(overviewNames).not.toBeChecked()
    await camera.selectOption("walk")
    const viewport = page.getByRole("group", { name: "걷기 영역" })
    await expect(viewport).toBeFocused()
    await expect(roomNames).not.toBeChecked()
    await roomNames.check()
    const settings = page.getByRole("button", { name: "눈높이 카메라 설정" })
    const height = page.getByRole("slider", { name: "카메라 높이" })
    const fov = page.getByRole("slider", { name: "수직 시야각" })
    await settings.click()
    await expect(height).toHaveValue("160")
    await expect(fov).toHaveValue("65")
    await height.press("Home")
    await fov.press("End")
    await expect(height).toHaveValue("40")
    await expect(fov).toHaveValue("90")
    await settings.click()
    await page.getByRole("button", { name: "앞으로 걷기", exact: true }).click()
    await page.getByRole("button", { name: "렌더 스튜디오 열기" }).click()
    const studio = page.getByRole("dialog", { name: "렌더 스튜디오" })
    await expect(studio.getByAltText("3D 편집기 시점 미리보기")).toBeVisible()
    await studio.getByRole("button", { name: "촬영하기", exact: true }).click()
    await studio.getByRole("button", { name: /3D 편집기 시점 열기/ }).click()
    const download = page.waitForEvent("download")
    await studio.getByRole("link", { name: "PNG 다운로드" }).click()
    const png = await readFile((await (await download).path())!)
    expect(png.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
    await studio.getByRole("button", { name: "렌더 스튜디오 닫기" }).click()
    await viewport.press("Escape")
    await expect(camera).toHaveValue("orbit")
    await camera.selectOption("top")
    await expect(overviewNames).not.toBeChecked()
    await overviewNames.check()
    await expect(
      page.getByRole("button", { name: "화면에 맞추기" })
    ).toBeEnabled()
    await mode.getByText("2D", { exact: true }).click()
    await expect(camera).toHaveCount(0)
    await expect(settings).toHaveCount(0)
    await expect(roomNames).toHaveCount(0)
    await mode.getByText("VR", { exact: true }).click()
    await expect(roomNames).toBeChecked()
    await roomNames.uncheck()
    await expect(camera).toHaveCount(0)
    await mode.getByText("3D", { exact: true }).click()
    await expect(camera).toHaveValue("orbit")
    await camera.selectOption("walk")
    await settings.click()
    await expect(height).toHaveValue("40")
    await expect(fov).toHaveValue("90")
    await page.getByRole("button", { name: "기본값 복원" }).click()
    await expect(height).toHaveValue("160")
    await expect(fov).toHaveValue("65")
    await expect(roomNames).not.toBeChecked()
  }
)

suite(
  "the small-screen minimap clears the names and camera controls @narrow",
  async ({ page }, info) => {
    await page.setViewportSize({
      width: info.project.name === "narrow" ? 320 : 390,
      height: 844,
    })
    await page.goto("/")
    await page.getByRole("button", { name: "미니맵 열기" }).click()
    const panel = await page.locator("#viewport-minimap-panel").boundingBox()
    const names = await page.getByText("방 이름", { exact: true }).boundingBox()
    const fit = await page
      .getByRole("button", { name: "화면에 맞추기" })
      .boundingBox()
    const toggle = await page
      .getByRole("button", { name: "미니맵 닫기" })
      .boundingBox()
    expect(toggle!.x).toBeGreaterThanOrEqual(fit!.x + fit!.width)
    expect(panel!.x).toBeGreaterThanOrEqual(names!.x + names!.width)
    expect(panel!.y).toBeGreaterThanOrEqual(fit!.y + fit!.height)
  }
)
