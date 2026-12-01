import { expect, test, type Page } from "@playwright/test"
import type { Project } from "../../src/features/studio/types"

const originalName = "성수동 단독주택"

async function openGuestCopy(page: Page) {
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true })
  const menu = (name: string) =>
    page.getByRole("menuitem", { name, exact: true })
  const active = () =>
    page.evaluate(
      () =>
        JSON.parse(
          localStorage.getItem("kokoro-remodel-project-v1") ?? "null"
        ) as Project | null
    )
  await page.goto("/")
  await expect(
    page.getByRole("radio", { name: "3D", exact: true })
  ).toBeChecked()
  await button(originalName + " 프로젝트 메뉴").click()
  await menu("사본 만들기").click()
  await page
    .getByRole("textbox", { name: "사본 이름 (선택)" })
    .fill("거실 배치안")
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "사본 만들기", exact: true })
    .click()
  await expect(button("거실 배치안 프로젝트 메뉴")).toBeVisible()
  return { button, menu, active }
}

test("a guest can edit a copy without changing the original and cancel its deletion @narrow", async ({
  page,
}, info) => {
  const { button, menu, active } = await openGuestCopy(page)
  const narrow = info.project.name === "narrow"
  const copy = await active(),
    chair = copy!.furniture.find((i) => i.catalogId === "chair-shell")!
  if (narrow) await button("방과 가구").click()
  await page.getByRole("button", { name: /^거실 가구/ }).click()
  if (narrow) {
    await button("가구 놓기").click()
    await page.getByRole("tab", { name: /배치한 가구/ }).click()
    await page.locator(`[data-furniture-id="${chair.id}"]`).click()
    await button("셸 체어 자세히").click()
  } else await button("셸 체어 편집").click()
  await page.getByRole("slider", { name: "가구 방향" }).press("ArrowRight")
  await expect
    .poll(
      async () =>
        (await active())!.furniture.find((i) => i.id === chair.id)!.rotation
    )
    .not.toBe(chair.rotation)
  await page.reload()
  await expect(button("거실 배치안 프로젝트 메뉴")).toBeVisible()
  await button("거실 배치안 프로젝트 메뉴").click()
  await menu("내 프로젝트").click()
  await button(originalName + " 열기").click()
  await expect(button(originalName + " 프로젝트 메뉴")).toBeVisible()
  expect(
    (await active())!.furniture.find((i) => i.id === chair.id)!.rotation
  ).toBe(chair.rotation)
  await button(originalName + " 프로젝트 메뉴").click()
  await menu("내 프로젝트").click()
  await button("거실 배치안 삭제").click()
  await button("취소").click()
  await expect(button("거실 배치안 열기")).toBeVisible()
})

test("a guest can distinguish an empty house from two saved plans and delete it @narrow", async ({
  page,
}, info) => {
  const { button, menu, active } = await openGuestCopy(page)
  const narrow = info.project.name === "narrow"
  await button("거실 배치안 프로젝트 메뉴").click()
  await menu("내 프로젝트").click()
  await button("새 프로젝트").click()
  await page
    .getByRole("textbox", { name: "프로젝트 이름", exact: true })
    .fill("빈 집")
  await button("만들기").click()
  await expect(button("빈 집 프로젝트 메뉴")).toBeVisible()
  await page.reload()
  await button("빈 집 프로젝트 메뉴").click()
  await menu("내 프로젝트").click()
  await expect(button("거실 배치안 열기")).toBeVisible()
  await expect(button(originalName + " 열기")).toBeVisible()
  await expect(page.locator(".managed-project").first()).toHaveAccessibleName(
    "빈 집 열기"
  )
  const blank = button("빈 집 열기")
  await expect(blank).toHaveAccessibleDescription(
    "아직 집 구조를 그리지 않았어요."
  )
  await expect(blank.getByText("빈 도면")).toBeVisible()
  const savedRow = button(originalName + " 열기")
  await expect(savedRow.locator(".room-outline-walls")).toBeVisible()
  if (narrow) {
    const preview = (await savedRow
      .locator(".room-outline-thumb")
      .boundingBox())!
    const title = (await savedRow
      .getByText(originalName, { exact: true })
      .boundingBox())!
    const remove = (await button(originalName + " 삭제").boundingBox())!
    expect(preview.x + preview.width).toBeLessThanOrEqual(title.x)
    expect(title.x + title.width).toBeLessThanOrEqual(remove.x)
    expect(remove.x + remove.width).toBeLessThanOrEqual(
      page.viewportSize()!.width
    )
    expect(title.y + title.height).toBeGreaterThan(preview.y)
    expect(title.y).toBeLessThan(preview.y + preview.height)
  }
  await page.screenshot({
    animations: "disabled",
    path: info.outputPath("guest-project-library.png"),
  })
  await button("빈 집 삭제").click()
  await button("삭제 확인").click()
  await expect(button("빈 집 열기")).toHaveCount(0)
  await button("닫기").click()
  await page.reload()
  expect((await active())?.name).not.toBe("빈 집")
})
