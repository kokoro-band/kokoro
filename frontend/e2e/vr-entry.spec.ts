import { expect, test } from "@playwright/test"
import starter from "../../docs/contracts/starter-home.json" with { type: "json" }
import type { Project } from "../src/features/studio/types"

test("VR entry controls and starting rooms remain reachable in a short viewport @narrow", async ({
  page,
}, info) => {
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
  await entry.getByText("컨트롤러 조작법", { exact: true }).click()
  await expect(entry.getByText("왼쪽 스틱", { exact: true })).toBeVisible()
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
})
