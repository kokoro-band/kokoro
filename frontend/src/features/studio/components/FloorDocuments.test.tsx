// @vitest-environment happy-dom
import { act } from "react"
import { createRoot } from "react-dom/client"
import { SnackbarProvider } from "seed-design/ui/snackbar"
import { afterEach, expect, it, vi } from "vite-plus/test"

import { sampleProject } from "../data"
import { estimateCsv } from "../document-export"
import { buildEstimate } from "../estimate"
import { addFloor } from "../floors"
import { formatPrice } from "../format"
import { EstimateDocument } from "./EstimateDocument"
import { SpecificationDocument } from "./SpecificationDocument"

const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
  vi.unstubAllGlobals()
})

function twoFloors() {
  const { project } = addFloor(structuredClone(sampleProject), {
    copyOutline: true,
    name: "다락",
  })
  return project
}

async function render(node: React.ReactNode) {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true)
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  cleanups.push(async () => {
    await act(async () => root.unmount())
    container.remove()
  })
  await act(async () =>
    root.render(<SnackbarProvider>{node}</SnackbarProvider>)
  )
  return container
}

it("shows a subtotal for every floor in the estimate and its CSV", async () => {
  const project = twoFloors()
  const estimate = buildEstimate(project)
  const container = await render(
    <EstimateDocument
      project={project}
      includeVat={false}
      onIncludeVatChange={() => undefined}
    />
  )
  const rows = [...container.querySelectorAll("tr.doc-floor-subtotal")].map(
    (row) => row.textContent
  )
  expect(rows).toEqual([
    `1층 소계${formatPrice(estimate.floors[0].subtotal)}`,
    `다락 소계${formatPrice(estimate.floors[1].subtotal)}`,
  ])
  expect(estimateCsv(project.name, estimate)).toContain("1층 소계")
})

it("lists every floor with its height in the specification", async () => {
  const container = await render(
    <SpecificationDocument project={twoFloors()} />
  )
  const table = [...container.querySelectorAll("table")].find((element) =>
    element.querySelector("caption")?.textContent?.includes("층별 구성")
  )
  expect(table?.textContent).toContain("다락")
  expect(table?.textContent).toContain(
    `${Math.round(sampleProject.room!.wallHeight * 1000)}`
  )
})
