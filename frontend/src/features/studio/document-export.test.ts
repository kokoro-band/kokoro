import { describe, expect, it } from "vite-plus/test"

import { catalog, sampleProject } from "./data"
import {
  csvCell,
  documentFileName,
  estimateCsv,
  estimateText,
  specificationCsv,
  specificationText,
  toCsv,
} from "./document-export"
import { buildEstimate } from "./estimate"
import { buildSpecification } from "./specification"

const now = new Date("2026-11-18T09:30:00.000Z")

describe("csv", () => {
  it("leaves plain cells and numbers alone", () => {
    expect(csvCell("거실")).toBe("거실")
    expect(csvCell(890000)).toBe("890000")
    expect(csvCell(2.2)).toBe("2.2")
  })

  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("2.2, 0.92")).toBe('"2.2, 0.92"')
    expect(csvCell('3인 "클라우드"')).toBe('"3인 ""클라우드"""')
    expect(csvCell("첫 줄\n둘째 줄")).toBe('"첫 줄\n둘째 줄"')
    expect(csvCell("a\r\nb")).toBe('"a\r\nb"')
  })

  it("neutralizes text that a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)")
    expect(csvCell("+82")).toBe("'+82")
    expect(csvCell("@me")).toBe("'@me")
    expect(csvCell("-1")).toBe("'-1")
    expect(csvCell(-1)).toBe("-1")
  })

  it("starts with a UTF-8 BOM and joins rows with CRLF", () => {
    const csv = toCsv([
      ["방", "금액"],
      ["거실, 주방", 1000],
    ])
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toBe('﻿방,금액\r\n"거실, 주방",1000\r\n')
  })
})

describe("estimate export", () => {
  const estimate = buildEstimate(sampleProject, { includeVat: true, now })
  const sofa = catalog.find((item) => item.id === "sofa-cloud")

  it("writes one row per line with raw numbers and the disclaimer", () => {
    const csv = estimateCsv(sampleProject.name, estimate)
    const rows = csv.slice(1).split("\r\n")
    expect(rows[0]).toBe("견적서,성수동 단독주택")
    expect(csv).toContain("예시 가격")
    expect(rows).toContain("방,구분,품목,규격,수량,단위,단가,금액")
    expect(rows).toContain(
      `거실,가구,클라우드 소파,2.2 × 0.92 m,1,개,${sofa?.price},${sofa?.price}`
    )
    expect(rows).toContain(`,,,,,,부가세 (10%),${estimate.vat}`)
    expect(rows).toContain(`,,,,,,합계,${estimate.total}`)
  })

  it("leaves VAT out of the CSV when it is not included", () => {
    const csv = estimateCsv(
      sampleProject.name,
      buildEstimate(sampleProject, { now })
    )
    expect(csv).not.toContain("부가세 (10%)")
    expect(csv).toContain("부가세 별도")
  })

  it("copies a readable plain text summary", () => {
    const text = estimateText(sampleProject.name, estimate)
    expect(text).toContain("성수동 단독주택 견적서")
    expect(text).toContain("[거실]")
    expect(text).toContain(
      `클라우드 소파 × 1  ₩${sofa?.price.toLocaleString("ko-KR")}`
    )
    expect(text).toContain(`합계 ₩${estimate.total.toLocaleString("ko-KR")}`)
    expect(text).toContain("예시 가격")
  })
})

describe("specification export", () => {
  const spec = buildSpecification(sampleProject)

  it("writes overview, rooms, openings and schedule tables", () => {
    const rows = specificationCsv(spec).slice(1).split("\r\n")
    expect(rows[0]).toBe("시방서,성수동 단독주택")
    expect(rows).toContain("방,넓이(㎡),넓이(평),둘레(m),문,창,가구")
    expect(rows).toContain("거실,12.16,3.68,14.00,2,1,4")
    expect(rows).toContain("구분,위치,벽,폭(m),하단(m),상단(m)")
    expect(rows).toContain("문,거실 · 현관,내벽,0.90,0.00,2.10")
    expect(rows).toContain("카탈로그 ID,품목,종류,가로(m),깊이(m),수량")
    expect(rows).toContain("sofa-cloud,클라우드 소파,소파,2.20,0.92,1")
  })

  it("copies a readable plain text summary", () => {
    const text = specificationText(spec)
    expect(text).toContain("성수동 단독주택 시방서")
    expect(text).toContain("방 10곳 · 문 8개 · 창 8개")
    expect(text).toContain("거실 12.16㎡ (3.68평)")
  })
})

describe("documentFileName", () => {
  it("removes characters that file systems reject", () => {
    expect(documentFileName('우리/집:"A"', "견적서", "csv")).toBe(
      "우리_집__A_-견적서.csv"
    )
    expect(documentFileName("  ", "시방서", "csv")).toBe("코코로-시방서.csv")
  })
})
