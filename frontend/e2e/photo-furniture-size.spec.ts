import { randomUUID } from "node:crypto"
import { fileURLToPath } from "node:url"
import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import type { Furniture, Project } from "../src/features/studio/types"
import {
  createRoom,
  openFurniture,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
} from "./helpers"

suite(
  "a previously measured chair can be resized in place and reopened @narrow",
  async ({ page, request, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const room = await createRoom(page, (id) => projectIds.push(id))
    const chair: Furniture = {
      id: randomUUID(),
      name: "사진 의자",
      catalogId: "custom-box",
      category: mobile ? "기타" : "의자",
      x: 1.5,
      z: 2,
      rotation: 15,
      color: "#D9D4CC",
      size: { width: 0.83, depth: 0.51, height: 0.97 },
    }
    const path = "/projects/" + room.id + "/layout"
    const seed = await request.put(apiURL + path, {
      data: { furniture: [chair], expectedRevision: room.revision },
    })
    expect(seed.ok()).toBe(true)
    const saved = (await seed.json()) as Project
    await reloadProject(page, saved)
    if (mobile) {
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
      await page.getByRole("tab", { name: "배치한 가구 1" }).click()
      await page.locator(`[data-furniture-id="${chair.id}"]`).click()
      await page.getByRole("button", { name: "사진 의자 자세히" }).click()
    } else {
      await page
        .getByRole("button", { name: "사진 의자 편집", exact: true })
        .click()
    }
    await page.getByRole("button", { name: /치수.*수정/ }).click()
    const fields = page.getByRole("region", { name: "사진 가구 수정" })
    await expect(fields.getByLabel("가구 가로")).toBeFocused()
    await fields.getByLabel("가구 가로").fill("2")
    await expect(
      fields.getByRole("button", { name: "변경 적용" })
    ).toBeDisabled()
    await fields.getByLabel("가구 가로").fill("68")
    await fields.getByLabel("가구 깊이").fill("45")
    await fields.getByLabel("가구 높이").fill("77")
    const write = savedResponse(page, path)
    await fields.getByRole("button", { name: "변경 적용" }).click()
    const resized = await projectResponse(await write)
    expect(resized.revision).toBe(saved.revision! + 1)
    expect(resized.furniture).toEqual([
      {
        ...saved.furniture[0],
        size: { width: 0.68, depth: 0.45, height: 0.77 },
      },
    ])
    if (mobile)
      await page
        .locator(".mobile-sheet")
        .getByRole("button", { name: "닫기", exact: true })
        .click()
    const undo = savedResponse(page, path)
    await page.getByRole("button", { name: "실행 취소", exact: true }).click()
    expect((await projectResponse(await undo)).furniture).toEqual(
      saved.furniture
    )
    const redo = savedResponse(page, path)
    await page.getByRole("button", { name: "다시 실행", exact: true }).click()
    const restored = await projectResponse(await redo)
    expect(restored.furniture).toEqual(resized.furniture)
    await reloadProject(page, restored)
    if (mobile) return

    // The pose and dimensions stay fixed while the existing 3D group loads the chosen model.
    await page.getByRole("radio", { name: "3D", exact: true }).click()
    const inspector = page.getByRole("button", {
      name: "사진 의자 편집",
      exact: true,
    })
    await inspector.click()
    const edit = page.getByRole("button", {
      name: "치수와 외형 수정",
      exact: true,
    })
    await edit.click()
    const choices = fields.getByRole("group", { name: "가구 외형 후보" })
    const alternative = choices.getByRole("button", { pressed: false }).first()
    const thumbnail = await alternative.locator("img").getAttribute("src")
    const modelCatalogId = thumbnail
      ?.split("/")
      .at(-1)
      ?.replace(/\.webp$/, "")
    expect(modelCatalogId).toBeTruthy()
    await alternative.click()
    const changedModel = page.waitForResponse(
      (response) =>
        response.ok() &&
        new URL(response.url()).pathname.endsWith(
          "/models/" + modelCatalogId + ".glb"
        )
    )
    const changedLayout = savedResponse(page, path)
    await fields.getByRole("button", { name: "변경 적용" }).click()
    const changed = await projectResponse(await changedLayout)
    expect(changed.furniture).toEqual([
      { ...restored.furniture[0], modelCatalogId },
    ])
    await changedModel
    await reloadProject(page, changed)

    await inspector.click()
    await edit.click()
    await expect(
      choices.getByRole("button", { pressed: true }).locator("img")
    ).toHaveAttribute("src", thumbnail!)
    await fields.getByRole("button", { name: "자동 추천 사용" }).click()
    const resetLayout = savedResponse(page, path)
    await fields.getByRole("button", { name: "변경 적용" }).click()
    const reset = await projectResponse(await resetLayout)
    expect(reset.furniture).toEqual(restored.furniture)
    await reloadProject(page, reset)
  }
)

suite(
  "the photo dialog remains accessible from the room furniture sheet @narrow",
  async ({ page, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    await createRoom(page, (id) => projectIds.push(id))
    if (mobile)
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
    await page
      .getByRole("button", { name: "거실 비어 있어요", exact: true })
      .click()
    if (mobile)
      await page.getByRole("button", { name: "가구 놓기", exact: true }).click()
    const opener = page.getByRole("button", {
      name: "사진으로 추가",
      exact: true,
    })
    await opener.click()
    const dialog = page.getByRole("dialog", { name: "사진으로 가구 추가" })
    const picker = dialog.getByRole("button", {
      name: "사진 고르기",
      exact: true,
    })
    await picker.focus()
    await expect(picker).toBeFocused()
    await dialog.getByRole("button", { name: "닫기", exact: true }).click()
    await expect(dialog).toBeHidden()
    await expect(opener).toBeVisible()
  }
)

suite(
  "adds a photo with corrected catalog dimensions when measurement is offline @narrow",
  async ({ page, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const room = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, mobile)
    await page
      .getByRole("button", { name: "사진으로 추가", exact: true })
      .click()
    const dialog = page.getByRole("dialog", { name: "사진으로 가구 추가" })
    const chooser = page.waitForEvent("filechooser")
    await dialog
      .getByRole("button", {
        name: mobile ? "사진 찍기" : "사진 고르기",
        exact: true,
      })
      .click()
    const file = await chooser
    expect(await file.element().getAttribute("capture")).toBe(
      mobile ? "environment" : null
    )
    await file.setFiles(
      fileURLToPath(
        new URL("../public/models/thumbnails/chair-shell.webp", import.meta.url)
      )
    )
    const image = dialog.getByRole("img", { name: "고른 가구 사진" })
    await expect
      .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
      .toBeGreaterThan(0)
    const box = (await image.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.9, box.y + box.height * 0.9)
    await page.mouse.up()
    await page.route("**/measure?box=**", (route) =>
      route.abort("connectionrefused")
    )
    await dialog.getByRole("button", { name: "크기 재기" }).click()
    await expect(dialog).toContainText("측정 서버에 연결하지 못했어요")
    await dialog.getByRole("button", { name: "종류와 치수 입력" }).click()
    await dialog.getByLabel("이름", { exact: true }).fill("우리 집 의자")
    await dialog.getByRole("combobox").click()
    await page.getByRole("option", { name: "의자", exact: true }).click()
    await expect(dialog).toContainText("셸 체어")
    await expect(dialog.getByLabel("가로", { exact: true })).toHaveValue("65")
    await expect(dialog.getByLabel("높이", { exact: true })).toHaveValue("80")
    await dialog.getByLabel("가로", { exact: true }).fill("58")
    await expect(dialog.getByText("직접 입력", { exact: true })).toHaveCount(1)
    await expect(
      dialog.getByText("카탈로그 예시", { exact: true })
    ).toHaveCount(2)
    const write = savedResponse(page, `/projects/${room.id}/layout`)
    await dialog.getByRole("button", { name: "추가하기", exact: true }).click()
    const saved = await projectResponse(await write)
    expect(saved.furniture).toHaveLength(1)
    expect(saved.furniture[0]).toMatchObject({
      name: "우리 집 의자",
      category: "의자",
      catalogId: "custom-box",
      size: { width: 0.58, depth: 0.65, height: 0.8 },
    })
    await reloadProject(page, saved)
  }
)
