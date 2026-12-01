import process from "node:process"
import type { Page } from "@playwright/test"
import { createRoom } from "./helpers"

export async function openRenderStudio(page: Page, projectIds: string[]) {
  if (process.env.KOKORO_E2E_API) {
    await createRoom(page, (id) => projectIds.push(id))
  } else {
    await page.goto("/")
  }
  await page.getByRole("button", { name: "렌더 스튜디오 열기" }).click()
  return page.getByRole("dialog", { name: "렌더 스튜디오" })
}
