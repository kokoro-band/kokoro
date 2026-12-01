import { expect } from "@playwright/test"
import { suite as test } from "./helpers"
import { openRenderStudio } from "./render-studio"
import { readFile } from "node:fs/promises"

test("render shots persist as PNGs and can be selected as a project cover or removed @narrow", async ({
  page,
  projectIds,
}) => {
  const dialog = await openRenderStudio(page, projectIds)
  await dialog.getByLabel("카메라", { exact: true }).selectOption("top")
  await dialog.getByLabel("화면 비율").selectOption("1:1")
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await dialog.getByRole("button", { name: /집 전체 위에서.*열기/ }).click()
  const download = page.waitForEvent("download")
  await dialog.getByRole("link", { name: "PNG 다운로드" }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^kokoro-render-[a-z0-9-]+\.png$/)
  const bytes = await readFile((await file.path())!)
  expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1280, 1280])
  await dialog.getByRole("button", { name: "갤러리로 돌아가기" }).click()
  await page.reload()
  await page.getByRole("button", { name: "렌더 스튜디오 열기" }).click()
  await dialog.getByRole("button", { name: "갤러리", exact: true }).click()
  await expect(dialog.getByText("대표 이미지", { exact: true })).toBeVisible()
  await dialog.getByRole("button", { name: /집 전체 위에서.*열기/ }).click()
  await dialog.getByRole("button", { name: "이미지 삭제" }).click()
  await dialog.getByRole("button", { name: "삭제 확인" }).click()
  await expect(dialog.getByText("촬영한 렌더샷이 없어요.")).toBeVisible()
})

test("WebGL failure gives a recoverable Korean message and no gallery entry", async ({
  page,
  projectIds,
}) => {
  await page.addInitScript(() => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      "getContext"
    )!.value as HTMLCanvasElement["getContext"]
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...args: unknown[]
    ) {
      if (type === "webgl2" || type === "webgl") return null
      return Reflect.apply(original, this, [type, ...args])
    } as typeof original
  })
  const dialog = await openRenderStudio(page, projectIds)
  await dialog.getByLabel("카메라", { exact: true }).selectOption("iso")
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await expect(dialog.getByRole("alert")).toContainText("WebGL")
  await dialog.getByRole("button", { name: "갤러리", exact: true }).click()
  await expect(dialog.getByText("촬영한 렌더샷이 없어요.")).toBeVisible()
})

test("cancelling while the PNG encoder is pending immediately restores the controls and keeps the gallery empty", async ({
  page,
  projectIds,
}) => {
  const dialog = await openRenderStudio(page, projectIds)
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      "toBlob"
    )!.value as HTMLCanvasElement["toBlob"]
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      if (this.width === 1280) {
        document.body.dataset.encoderPending = "true"
        return
      }
      original.call(this, callback, type, quality)
    }
  })
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await expect(page.locator("body")).toHaveAttribute(
    "data-encoder-pending",
    "true"
  )
  await dialog.getByRole("button", { name: "촬영 취소", exact: true }).click()
  await expect(dialog.getByRole("status")).toHaveText("촬영을 취소했어요.")
  await dialog.getByRole("button", { name: "갤러리", exact: true }).click()
  await expect(dialog.getByText("촬영한 렌더샷이 없어요.")).toBeVisible()
})

test("a rejected image write leaves no partial shot and the user can retry", async ({
  page,
  projectIds,
}) => {
  const dialog = await openRenderStudio(page, projectIds)
  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(
      IDBObjectStore.prototype,
      "add"
    )!.value as IDBObjectStore["add"]
    IDBObjectStore.prototype.add = function (value, key) {
      if (value instanceof Blob) {
        IDBObjectStore.prototype.add = original
        throw new DOMException("Storage full", "QuotaExceededError")
      }
      return original.call(this, value, key)
    }
  })
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await expect(dialog.getByRole("alert")).toContainText("저장하지 못했어요")
  await dialog.getByRole("button", { name: "갤러리", exact: true }).click()
  await expect(dialog.getByText("촬영한 렌더샷이 없어요.")).toBeVisible()
  await dialog.getByRole("button", { name: "촬영", exact: true }).click()
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await expect(
    dialog.getByRole("button", { name: /.*열기$/ }).first()
  ).toBeVisible()
})

test("room panoramas download as 2:1 PNGs and turn with the keyboard", async ({
  page,
  projectIds,
}) => {
  const dialog = await openRenderStudio(page, projectIds)
  await dialog.getByLabel("카메라", { exact: true }).selectOption("panorama")
  await expect(dialog.getByLabel("화면 비율")).toHaveValue("2:1")
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await dialog.getByRole("button", { name: /360° 파노라마.*열기/ }).click()
  const viewer = dialog.getByRole("region", { name: /360° 파노라마/ })
  await expect(viewer.locator("canvas")).toBeVisible()
  const download = page.waitForEvent("download")
  await dialog.getByRole("link", { name: "PNG 다운로드" }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^kokoro-render-[a-z0-9-]+\.png$/)
  const bytes = await readFile((await file.path())!)
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1280, 640])
  const before = await viewer.screenshot()
  await viewer.focus()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("ArrowUp")
  expect((await viewer.screenshot()).equals(before)).toBe(false)
})
