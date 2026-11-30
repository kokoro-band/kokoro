import { existsSync, readFileSync } from "node:fs"
import { expect, it } from "vite-plus/test"
import { catalog } from "./data"

it.each(catalog)("ships a transparent overhead view for $id", (item) => {
  const url = new URL(
    `../../../public/models/plan/${item.id}.webp`,
    import.meta.url
  )
  expect(existsSync(url), item.id).toBe(true)
  const bytes = readFileSync(url)
  expect(bytes.toString("ascii", 8, 12)).toBe("WEBP")
  expect(bytes.toString("ascii", 12, 16)).toBe("VP8X")
  expect(bytes[20] & 16).toBe(16)
  const width = bytes.readUIntLE(24, 3) + 1
  const height = bytes.readUIntLE(27, 3) + 1
  expect(Math.max(width, height)).toBe(384)
  expect(
    Math.abs(width / height - item.width / item.depth) * height
  ).toBeLessThan(3)
})
