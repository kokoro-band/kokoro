import { expect } from "@playwright/test"
import { apiURL } from "../playwright.config"
import {
  createRoom,
  openFurniture,
  projectResponse,
  reloadProject,
  savedResponse,
  suite,
  summary,
} from "./helpers"

suite(
  "@narrow changes the color of a placed KALLAX while preserving its placement",
  async ({ page, request, projectIds }, info) => {
    const mobile = info.project.name === "narrow"
    const room = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, mobile)
    const search = page.getByRole("searchbox", { name: "가구 검색" })
    await search.fill("703.518.86")
    await page
      .getByRole("button", { name: "칼락스 4칸 선반 화이트 상세 보기" })
      .click()
    const detail = page.getByRole("region", {
      name: "칼락스 4칸 선반 화이트 상세",
    })
    await expect(detail).toContainText("76.5 cm")
    await expect(
      detail.getByRole("link", { name: "제조사 규격" })
    ).toHaveAttribute("href", /white-70351886\/$/)
    await expect(
      detail.getByRole("link", { name: "오늘의집 상품" })
    ).toHaveAttribute("href", "https://store.ohou.se/goods/2275205")
    await page.getByRole("button", { name: "가구 목록으로" }).click()
    await search.fill("50351892")
    const response = savedResponse(page, `/projects/${room.id}/layout`)
    const name = "칼락스 4칸 선반 블랙브라운"
    await page
      .getByRole("button", { name: `${name} 거실에 놓기`, exact: true })
      .click()
    const saved = await projectResponse(await response)
    expect(saved.furniture).toHaveLength(1)
    expect(saved.furniture[0].catalogId).toBe("ikea-50351892")
    const layoutPath = `/projects/${room.id}/layout`
    const original = {
      ...saved.furniture[0],
      rotation: 37,
      flipX: true,
      flipZ: true,
    }
    const seed = await request.put(apiURL + layoutPath, {
      data: { furniture: [original], expectedRevision: saved.revision },
    })
    expect(seed.ok()).toBe(true)
    await reloadProject(page, await seed.json())

    if (mobile) {
      await page.getByRole("button", { name: "방과 가구", exact: true }).click()
      await page.getByRole("tab", { name: "배치한 가구 1" }).click()
      await page.locator(`[data-furniture-id="${original.id}"]`).click()
      await page
        .getByRole("button", { name: name + " 자세히", exact: true })
        .click()
    } else {
      await page
        .getByRole("button", { name: name + " 편집", exact: true })
        .click()
    }

    const colors = page.getByRole("region", { name: "색상 옵션" })
    const white = colors.getByRole("button", { name: "화이트", exact: true })
    await expect(
      colors.getByRole("button", { name: "블랙브라운" })
    ).toHaveAttribute("aria-pressed", "true")
    const writing = savedResponse(page, layoutPath)
    await white.click()
    const changed = await projectResponse(await writing)
    const whiteName = "칼락스 4칸 선반 화이트"
    expect(changed.furniture).toEqual([
      {
        ...original,
        catalogId: "ikea-70351886",
        name: whiteName,
        color: "#ECEBE5",
      },
    ])
    await expect(white).toHaveAttribute("aria-pressed", "true")
    await page.locator(".inspector-product-info summary").click()
    await expect(page.getByRole("region", { name: "상품 출처" })).toContainText(
      "703.518.86"
    )
    await expect(
      page.getByRole("link", { name: "제조사 규격" })
    ).toHaveAttribute("href", /white-70351886\/$/)
    if (mobile)
      await page
        .locator(".mobile-sheet")
        .getByRole("button", { name: "닫기", exact: true })
        .click()
    const undo = savedResponse(page, layoutPath)
    await page.getByRole("button", { name: "실행 취소", exact: true }).click()
    expect((await projectResponse(await undo)).furniture).toEqual([original])
    const redo = savedResponse(page, layoutPath)
    await page.getByRole("button", { name: "다시 실행", exact: true }).click()
    const restored = await projectResponse(await redo)
    expect(restored.furniture).toEqual(changed.furniture)
    await summary(page, restored, [whiteName])
    await expect(page.getByRole("main")).toContainText("₩64,900")
  }
)

suite(
  "@narrow restores the POÄNG armchair and its manufacturer price in the estimate",
  async ({ page, projectIds }, info) => {
    const room = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, info.project.name === "narrow")
    await page.getByRole("searchbox", { name: "가구 검색" }).fill("19240788")
    const name = "포엥 암체어 라이트베이지"
    const writing = savedResponse(page, `/projects/${room.id}/layout`)
    await page
      .getByRole("button", { name: `${name} 거실에 놓기`, exact: true })
      .click()
    const saved = await projectResponse(await writing)
    expect(saved.furniture.map((item) => item.catalogId)).toEqual([
      "ikea-19240788",
    ])
    await summary(page, saved, [name])
    await expect(page.getByRole("main")).toContainText("₩99,900")
  }
)

suite(
  "@narrow places three distinct living tables by article and restores the combined estimate",
  async ({ page, projectIds }, info) => {
    const room = await createRoom(page, (id) => projectIds.push(id))
    await openFurniture(page, info.project.name === "narrow")
    const tables = [
      ["104.499.09", "라크 보조테이블 화이트", "2973351"],
      ["703.530.22", "홀 수납테이블 아카시아", "230055"],
      ["905.340.03", "글라돔 트레이테이블 라이트블루", "4200152"],
    ]
    const ids: string[] = []
    for (const [article, name, offer] of tables) {
      await page.getByRole("searchbox", { name: "가구 검색" }).fill(article)
      await page.getByRole("button", { name: `${name} 상세 보기` }).click()
      const detail = page.getByRole("region", { name: `${name} 상세` })
      await expect(
        detail.getByRole("link", { name: "오늘의집 상품" })
      ).toHaveAttribute("href", `https://store.ohou.se/goods/${offer}`)
      const writing = savedResponse(page, `/projects/${room.id}/layout`)
      await detail
        .getByRole("button", { name: "거실에 놓기", exact: true })
        .click()
      const saved = await projectResponse(await writing)
      ids.push(`ikea-${article.replaceAll(".", "")}`)
      expect(saved.furniture.map((item) => item.catalogId)).toEqual(ids)
      if (ids.length === tables.length) {
        await summary(
          page,
          saved,
          tables.map(([, name]) => name)
        )
        await expect(page.getByRole("main")).toContainText("₩133,700")
      } else {
        if (info.project.name === "narrow") {
          await page
            .getByRole("button", { name: "가구 놓기", exact: true })
            .click()
        }
        const back = page.getByRole("button", { name: "가구 목록으로" })
        if (await back.isVisible()) await back.click()
      }
    }
  }
)
