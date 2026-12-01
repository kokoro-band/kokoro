import { catalog } from "./data"

const white = catalog.find((item) => item.id === "ikea-70351886")
const blackBrown = catalog.find((item) => item.id === "ikea-50351892")

// Both IKEA SKUs describe the same 4-cube unit. A color change must not resize its footprint.
const options =
  white?.commerce &&
  blackBrown?.commerce &&
  white.width === blackBrown.width &&
  white.depth === blackBrown.depth &&
  white.commerce.height === blackBrown.commerce.height
    ? [
        { label: "화이트", item: white },
        { label: "블랙브라운", item: blackBrown },
      ]
    : []

export function kallaxColorOptions(catalogId: string) {
  return options.some(({ item }) => item.id === catalogId) ? options : []
}
