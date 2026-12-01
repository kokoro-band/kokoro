import { readFile } from "node:fs/promises"
import process from "node:process"
import { expect } from "@playwright/test"
import { createRoom, suite } from "./helpers"

suite(
  "saves the current floor and a named room as separate 2D layout PNGs @narrow",
  async ({ page, projectIds }) => {
    if (process.env.KOKORO_E2E_API)
      await createRoom(page, (id) => projectIds.push(id))
    else await page.goto("/")
    await page.getByRole("radio", { name: "2D", exact: true }).click()
    await page.getByRole("button", { name: "렌더 스튜디오 열기" }).click()
    const studio = page.getByRole("dialog", { name: "렌더 스튜디오" })
    await expect(studio.getByLabel("카메라", { exact: true })).toHaveValue(
      "plan"
    )
    const scope = studio.getByLabel("배치도 범위")
    await expect(scope).toHaveValue("-1")
    await studio.getByRole("button", { name: "촬영하기", exact: true }).click()
    await expect(
      studio.getByRole("button", { name: "1층 전체 2D 배치도 열기" })
    ).toBeVisible()
    await studio.getByRole("button", { name: "촬영", exact: true }).click()
    await scope.selectOption({ label: "거실" })
    await studio.getByRole("button", { name: "촬영하기", exact: true }).click()
    await expect(
      studio.getByRole("button", { name: "1층 거실 2D 배치도 열기" })
    ).toBeVisible()
    await studio.getByRole("button", { name: "렌더 스튜디오 닫기" }).click()
    await expect(
      page.getByRole("radio", { name: "2D", exact: true })
    ).toBeChecked()
    await page.reload()
    await page.getByRole("button", { name: "렌더 스튜디오 열기" }).click()
    await studio.getByRole("button", { name: "갤러리", exact: true }).click()
    await studio
      .getByRole("button", { name: "1층 거실 2D 배치도 열기" })
      .click()
    const download = page.waitForEvent("download")
    await studio.getByRole("link", { name: "PNG 다운로드" }).click()
    const bytes = await readFile((await (await download).path())!)
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
    expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([
      1280, 720,
    ])
  }
)
