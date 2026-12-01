import { expect, test } from "@playwright/test"

test("@narrow the Kokoro link uses a small campfire at screen resolution and focuses the workspace", async ({
  page,
  request,
}) => {
  await page.goto("./")
  const brand = page.getByRole("link", { name: "코코로", exact: true })
  const logo = brand.locator("img")
  await expect(logo).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
  const logoUrl = await logo.evaluate((img: HTMLImageElement) => img.currentSrc)
  const brandUrl = (size: number) =>
    new URL(`assets/brand/campfire-${size}.png`, page.url()).href
  expect(logoUrl).toBe(brandUrl(36))
  for (const size of [16, 32]) {
    const tabIcon = page.locator(`link[rel="icon"][sizes="${size}x${size}"]`)
    await expect(tabIcon).toHaveCount(1)
    const iconUrl = await tabIcon.evaluate((link: HTMLLinkElement) => link.href)
    expect(iconUrl).toBe(brandUrl(size))
    const icon = await request.get(iconUrl)
    expect(icon.ok()).toBe(true)
    expect(icon.headers()["content-type"]).toContain("image/png")
    const png = await icon.body()
    expect(png.readUInt32BE(16)).toBe(size)
    expect(png.readUInt32BE(20)).toBe(size)
  }

  const flamePixels = await logo.evaluate((img: HTMLImageElement) => {
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = 16
    const ctx = canvas.getContext("2d")!
    ctx.drawImage(img, 0, 0, 16, 16)
    const { data } = ctx.getImageData(0, 0, 16, 16)
    let warm = 0
    let forest = 0
    for (let i = 0; i < data.length; i += 4) {
      const [red, green, blue, alpha] = data.subarray(i, i + 4)
      if (alpha < 200) continue
      if (red > 200 && red > green && green > blue) warm++
      if (green > red && green > blue && green < 120) forest++
    }
    return { warm, forest }
  })
  expect(flamePixels.warm).toBeGreaterThan(25)
  expect(flamePixels.forest).toBeGreaterThan(75)

  const projectMenu = page.getByRole("button", { name: /프로젝트 메뉴$/ })
  await expect(projectMenu).toBeVisible()
  const logoBox = await brand.boundingBox()
  const menuBox = await projectMenu.boundingBox()
  expect(logoBox!.x + logoBox!.width).toBeLessThanOrEqual(menuBox!.x)
  await brand.focus()
  await brand.press("Enter")
  await expect(page.getByRole("main")).toBeFocused()
})

test.describe("high-density header", () => {
  test.use({ deviceScaleFactor: 3 })

  test("the logo stays sharp without loading the full brand illustration", async ({
    page,
  }) => {
    await page.goto("./")
    const image = page
      .getByRole("link", { name: "코코로", exact: true })
      .locator("img")
    await expect
      .poll(() => image.evaluate((img: HTMLImageElement) => img.currentSrc))
      .toBe(new URL("assets/brand/campfire-108.png", page.url()).href)
    const hasOriginal = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .some((entry) => entry.name.endsWith("/kokoro-logo.png"))
    )
    expect(hasOriginal).toBe(false)
  })
})
