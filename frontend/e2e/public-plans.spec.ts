import { expect } from "@playwright/test"
import {
  expectPersistedProject,
  projectResponse,
  savedResponse,
  suite,
} from "./helpers"
import { prepare, read } from "./upload-helpers"

suite(
  "opens official housing plans by address and saves the reviewed layout @narrow",
  async ({ page, request, projectIds }, info) => {
    const initial = await prepare(
      page,
      info.project.name === "narrow",
      projectIds
    )
    await page.getByRole("button", { name: "새로 시작", exact: true }).click()
    await page.getByRole("menuitem", { name: /^공개 도면 찾기/ }).click()
    const finder = page.getByRole("dialog", { name: "공개 도면 찾기" })
    await expect(finder.getByRole("searchbox")).toBeFocused()
    await finder.getByRole("searchbox").fill("만덕동 818 51")
    await finder
      .getByRole("button", { name: "부산만덕5 e편한세상 금정산 51형" })
      .click()
    const dialog = page.getByRole("dialog", { name: "도면 이미지로 시작" })
    await expect(
      dialog.getByRole("link", { name: "LH 평면도 원본" })
    ).toHaveAttribute(
      "href",
      "https://www.data.go.kr/data/15037046/fileData.do"
    )
    await expect(dialog).toContainText("전용 51.5837㎡")
    await dialog.getByRole("button", { name: "이 배치로 시작" }).click()
    expectPersistedProject(await read(request, initial.id), initial)
    const saving = savedResponse(page, "/projects/" + initial.id + "/room")
    await page.getByRole("button", { name: "구조 저장", exact: true }).click()
    const saved = await projectResponse(await saving)
    expect(saved.room!.rooms.length).toBeGreaterThan(1)
    expect(saved.room).not.toEqual(initial.room)
    expectPersistedProject(await read(request, initial.id), saved)
  }
)
