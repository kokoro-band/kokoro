import { expect, type Page } from "@playwright/test"
import { readFile } from "node:fs/promises"
import { pathToFileURL } from "node:url"
import type { Shot } from "../src/features/studio/render-shots/types"

import { suite as test } from "./helpers"
import { openRenderStudio } from "./render-studio"

async function openProjectGallery(page: Page, projectIds: string[]) {
  const dialog = await openRenderStudio(page, projectIds)
  const gallery = dialog.getByRole("button", { name: "갤러리", exact: true })
  await gallery.click()
  const id = await dialog
    .getByRole("combobox", { name: "프로젝트" })
    .inputValue()
  const projectName = await dialog.locator(".shot-head span").innerText()
  const names = ["거실 <창가> & 식탁", "현관 복도", "넣지 않을 컷"]
  const originals = await page.evaluate(
    async ({ id, names }) => {
      const path = "/src/features/studio/render-shots/gallery-storage.ts"
      const {
        storeShot,
      }: {
        storeShot: (
          shot: Shot,
          image: Blob,
          signal: AbortSignal
        ) => Promise<void>
      } = await import(path)
      const canvas = document.createElement("canvas")
      canvas.width = 100
      canvas.height = 60
      const context = canvas.getContext("2d")!
      const originals: string[] = []
      for (const [index, name] of names.entries()) {
        context.fillStyle = ["#854428", "#dbe2ad", "#b7312d"][index]
        context.fillRect(0, 0, 100, 60)
        const image = await new Promise<Blob>((resolve) =>
          canvas.toBlob((file) => resolve(file!))
        )
        await storeShot(
          {
            id: "portfolio-" + index,
            projectId: id,
            projectName: "공간",
            name,
            createdAt: index,
            width: 100,
            height: 60,
            panorama: false,
            thumbnail: image,
          },
          image,
          new AbortController().signal
        )
        originals.push(canvas.toDataURL())
      }
      return originals
    },
    { id, names }
  )
  await gallery.click()
  await expect(
    dialog.getByRole("button", { name: names[0] + " 열기" })
  ).toBeVisible()
  await expect(
    dialog.getByRole("button", { name: "포트폴리오 만들기" })
  ).toBeVisible()
  await dialog.getByRole("button", { name: "포트폴리오 만들기" }).click()
  const prepare = dialog.getByRole("button", { name: "선택한 사진 준비하기" })
  await expect(prepare).toBeDisabled()
  await dialog.getByRole("button", { name: names[1], exact: true }).click()
  await dialog.getByRole("button", { name: names[0], exact: true }).click()
  await prepare.click()
  return { dialog, names, originals, projectName }
}

test("the selected original PNGs and captions open in order from one offline portfolio @narrow", async ({
  page,
  projectIds,
  context,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "canShare", {
      value: () => false,
      configurable: true,
    })
  )
  const { dialog, names, originals, projectName } = await openProjectGallery(
    page,
    projectIds
  )
  await expect(
    dialog.getByText("이 브라우저에서는 파일을 내려받아 공유할 수 있어요.")
  ).toBeVisible()
  const event = page.waitForEvent("download")
  await dialog.getByRole("link", { name: "포트폴리오 다운로드" }).click()
  const download = await event
  expect(download.suggestedFilename()).toBe("kokoro-portfolio.html")
  const path = test.info().outputPath(download.suggestedFilename())
  await download.saveAs(path)
  const html = await readFile(path, "utf8")
  expect(html).not.toContain(names[2])
  const recipient = await context.browser()!.newContext({ offline: true })
  const offline = await recipient.newPage()
  await offline.goto(pathToFileURL(path).href)
  await expect(offline.locator("figcaption")).toHaveText([names[1], names[0]])
  await expect(offline.locator("img")).toHaveCount(2)
  const images = await offline.locator("img").evaluateAll((images) =>
    images.map((image) => ({
      src: image.getAttribute("src"),
      width: (image as HTMLImageElement).naturalWidth,
    }))
  )
  expect(images).toEqual([
    { src: originals[1], width: 100 },
    { src: originals[0], width: 100 },
  ])
  await expect(offline.locator("script, iframe, link")).toHaveCount(0)
  await expect(offline.getByRole("heading", { level: 1 })).toHaveText(
    projectName
  )
  await recipient.close()
})

test("file sharing uses the chosen PNGs on a click and preserves download after system dismissal", async ({
  page,
  projectIds,
}) => {
  await page.addInitScript(() => {
    let shareAttempts = 0
    Object.defineProperties(navigator, {
      canShare: {
        configurable: true,
        value: (data: ShareData) => data.files?.length === 2,
      },
      share: {
        configurable: true,
        value: async (data: ShareData) => {
          const names = data.files!.map((file) => [
            file.name,
            file.type,
            file.size,
          ])
          document.body.dataset.shared = JSON.stringify({
            names,
            active: navigator.userActivation.isActive,
          })
          shareAttempts += 1
          if (shareAttempts === 1)
            throw new DOMException("Dismissed", "AbortError")
          if (shareAttempts === 2)
            throw new DOMException("Unavailable", "NotAllowedError")
        },
      },
    })
  })
  const { dialog } = await openProjectGallery(page, projectIds)
  const share = dialog.getByRole("button", { name: "기기로 공유" })
  await share.click()
  await expect(dialog.getByText("공유를 취소했어요.")).toBeVisible()
  const call = JSON.parse(
    (await page.locator("body").getAttribute("data-shared"))!
  ) as { names: [string, string, number][]; active: boolean }
  expect(call.active).toBe(true)
  expect(call.names.map(([name, type]) => [name, type])).toEqual([
    ["01-kokoro-render-portfolio-1.png", "image/png"],
    ["02-kokoro-render-portfolio-0.png", "image/png"],
  ])
  expect(call.names.every(([, , size]) => size > 0)).toBe(true)
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await share.click()
  await expect(
    dialog.getByText("공유를 시작하지 못했어요. 파일을 내려받아 주세요.")
  ).toBeVisible()
  await share.click()
  await expect(dialog.getByText("사진을 공유했어요.")).toBeVisible()
  await expect(
    dialog.getByRole("link", { name: "포트폴리오 다운로드" })
  ).toBeVisible()
})
