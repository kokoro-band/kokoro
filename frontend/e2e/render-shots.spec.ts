import { expect, type Locator } from "@playwright/test"
import { suite as test } from "./helpers"
import { openRenderStudio } from "./render-studio"
import { readFile } from "node:fs/promises"

test("render shots persist as PNGs and can be selected as a project cover or removed", async ({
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

async function centerLight(image: Locator, reading: "brightness" | "warmth") {
  return image.evaluate(async (element: HTMLImageElement, reading) => {
    await element.decode()
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 16
    const context = canvas.getContext("2d")!
    context.drawImage(
      element,
      element.naturalWidth / 4,
      element.naturalHeight / 4,
      element.naturalWidth / 2,
      element.naturalHeight / 2,
      0,
      0,
      16,
      16
    )
    const { data } = context.getImageData(0, 0, 16, 16)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) {
      const red = data[i]
      const green = data[i + 1]
      const blue = data[i + 2]
      sum += reading === "warmth" ? red - blue : (red + green + blue) / 3
    }
    return sum / (16 * 16)
  }, reading)
}

test("manual sunlight changes preview and saved PNG and resets to the chosen preset @narrow", async ({
  page,
  projectIds,
}) => {
  const dialog = await openRenderStudio(page, projectIds)
  await dialog.getByLabel("카메라", { exact: true }).selectOption("top")
  await dialog.getByLabel("시간대").selectOption("morning")
  const preview = dialog.getByRole("img", { name: "집 전체 위에서 미리보기" })
  await expect(preview).toBeVisible()
  const lit = await centerLight(preview, "brightness")
  await expect(dialog.getByText("조명 조절", { exact: true })).toBeVisible()
  await dialog.getByText("조명 조절", { exact: true }).click()
  const direction = dialog.getByRole("slider", { name: "햇빛 방향" })
  const presetDirection = await direction.inputValue()
  await direction.press("Home")
  await dialog.getByRole("slider", { name: "햇빛 높이" }).press("End")
  await dialog.getByRole("slider", { name: "햇빛 밝기" }).press("Home")
  await dialog.getByRole("slider", { name: "실내 밝기" }).press("Home")
  await expect
    .poll(() => centerLight(preview, "brightness"))
    .toBeLessThan(lit - 18)
  await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
  await dialog.getByRole("button", { name: /집 전체 위에서.*열기/ }).click()
  const original = dialog.locator(".shot-stage img")
  expect(await centerLight(original, "brightness")).toBeLessThan(lit - 18)
  await dialog.getByRole("button", { name: "촬영", exact: true }).click()
  await dialog.getByText("조명 조절", { exact: true }).click()
  await dialog.getByRole("button", { name: "조명 초기화" }).click()
  await expect(direction).toHaveValue(presetDirection)
  await expect
    .poll(() => centerLight(preview, "brightness"))
    .toBeCloseTo(lit, 0)
})

test("capture warmth changes in both directions and the PNG follows the preview @narrow", async ({
  page,
  projectIds,
}) => {
  const dialog = await openRenderStudio(page, projectIds)
  await dialog.getByLabel("카메라", { exact: true }).selectOption("top")
  const preview = dialog.getByRole("img", { name: "집 전체 위에서 미리보기" })
  const time = dialog.getByLabel("시간대")
  const original = await centerLight(preview, "warmth")
  await time.selectOption("morning")
  const morning = await centerLight(preview, "warmth")
  await time.selectOption("day")
  await dialog.getByText("조명 조절", { exact: true }).click()
  const temperature = dialog.getByRole("slider", { name: "조명 색온도" })
  await expect(temperature).toHaveAttribute("aria-valuetext", /기본/)

  async function compareDownloadWithPreview() {
    const previewWarmth = await centerLight(preview, "warmth")
    await dialog.getByRole("button", { name: "촬영하기", exact: true }).click()
    await dialog
      .getByRole("button", { name: /집 전체 위에서.*열기/ })
      .first()
      .click()
    const shot = dialog.locator(".shot-stage img")
    expect(
      Math.abs((await centerLight(shot, "warmth")) - previewWarmth)
    ).toBeLessThan(4)
    const link = dialog.getByRole("link", { name: "PNG 다운로드" })
    await expect(link).toHaveAttribute(
      "href",
      (await shot.getAttribute("src"))!
    )
    const download = page.waitForEvent("download")
    await link.click()
    const bytes = await readFile((await (await download).path())!)
    expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a")
    await dialog.getByRole("button", { name: "촬영", exact: true }).click()
    await dialog.getByText("조명 조절", { exact: true }).click()
  }

  await temperature.press("Home")
  await expect(temperature).toHaveValue("2700")
  await expect
    .poll(() => centerLight(preview, "warmth"))
    .toBeGreaterThan(original + 6)
  await compareDownloadWithPreview()

  await temperature.press("End")
  await expect(temperature).toHaveValue("8500")
  await expect
    .poll(() => centerLight(preview, "warmth"))
    .toBeLessThan(original - 6)
  await compareDownloadWithPreview()

  await dialog.getByRole("button", { name: "조명 초기화" }).click()
  await expect(temperature).toHaveAttribute("aria-valuetext", /기본/)
  await expect
    .poll(() => centerLight(preview, "warmth"))
    .toBeCloseTo(original, 0)

  await temperature.press("Home")
  await time.selectOption("morning")
  await expect(temperature).toHaveAttribute("aria-valuetext", /기본/)
  await expect
    .poll(() => centerLight(preview, "warmth"))
    .toBeCloseTo(morning, 0)
})
