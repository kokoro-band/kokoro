import type { Estimate } from "./estimate"
import { formatPrice } from "./format"
import type { Specification } from "./specification"

export const priceDisclaimer =
  "예시 가격 기준이에요. 예제 카탈로그 가격으로 계산했으며 실제 판매 가격이나 시공 견적이 아니에요."

const kindLabels = { furniture: "가구", finish: "마감", other: "기타" }

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "long" })

export function formatDocumentDate(iso: string) {
  return dateFormat.format(new Date(iso))
}

export function fixed(value: number | null) {
  return value === null ? "-" : value.toFixed(2)
}

export function areaText(squareMeters: number | null, pyeong: number | null) {
  return squareMeters === null || pyeong === null
    ? "계산 안 함"
    : `${fixed(squareMeters)}㎡ (${fixed(pyeong)}평)`
}

/**
 * CSV 한 칸입니다. 쉼표와 따옴표와 줄바꿈은 따옴표로 감싸고, 스프레드시트가
 * 수식으로 실행할 수 있는 글자로 시작하는 글은 앞에 '를 붙입니다.
 */
export function csvCell(value: string | number) {
  if (typeof value === "number") return String(value)
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

/** Excel이 한글을 UTF-8로 읽도록 BOM을 붙이고 줄은 CRLF로 끝냅니다. */
export function toCsv(rows: (string | number)[][]) {
  return `﻿${rows.map((row) => `${row.map(csvCell).join(",")}\r\n`).join("")}`
}

export function documentFileName(name: string, kind: string, ext: string) {
  const base = name.trim().replace(/[\\/:*?"<>|]/g, "_") || "코코로"
  return `${base}-${kind}.${ext}`
}

export function downloadFile(fileName: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

function quantityLabel(quantity: number, unit: "개" | "㎡") {
  return unit === "㎡" ? `${quantity}㎡` : `${quantity}`
}

export function estimateCsv(name: string, estimate: Estimate) {
  const rows: (string | number)[][] = [
    ["견적서", name],
    ["작성일", formatDocumentDate(estimate.generatedAt)],
    ["가격 기준", priceDisclaimer],
    [],
    ["방", "구분", "품목", "규격", "수량", "단위", "단가", "금액"],
  ]
  for (const section of estimate.sections) {
    for (const line of section.lines)
      rows.push([
        section.title,
        kindLabels[line.kind],
        line.name,
        line.spec,
        line.quantity,
        line.unit,
        line.unitPrice,
        line.amount,
      ])
    rows.push([
      "",
      "",
      "",
      "",
      "",
      "",
      `${section.title} 소계`,
      section.subtotal,
    ])
    const floor = estimate.floors.find((entry) => entry.id === section.floorId)
    if (
      floor &&
      estimate.sections.findLast((entry) => entry.floorId === floor.id) ===
        section
    )
      rows.push(["", "", "", "", "", "", `${floor.name} 소계`, floor.subtotal])
  }
  for (const floor of estimate.floors)
    if (!estimate.sections.some((section) => section.floorId === floor.id))
      rows.push(["", "", "", "", "", "", `${floor.name} 소계`, floor.subtotal])
  rows.push(["", "", "", "", "", "", "공급가액", estimate.subtotal])
  rows.push(
    estimate.includeVat
      ? ["", "", "", "", "", "", "부가세 (10%)", estimate.vat]
      : ["", "", "", "", "", "", "부가세 별도", 0]
  )
  rows.push(["", "", "", "", "", "", "합계", estimate.total])
  return toCsv(rows)
}

export function estimateText(name: string, estimate: Estimate) {
  const lines = [
    `${name} 견적서`,
    `작성일 ${formatDocumentDate(estimate.generatedAt)}`,
    priceDisclaimer,
  ]
  for (const section of estimate.sections) {
    lines.push("", `[${section.title}]`)
    for (const line of section.lines)
      lines.push(
        `${line.name} × ${quantityLabel(line.quantity, line.unit)}  ${formatPrice(line.amount)}`
      )
    lines.push(`소계 ${formatPrice(section.subtotal)}`)
  }
  if (estimate.floors.length)
    lines.push(
      "",
      ...estimate.floors.map(
        (floor) => `${floor.name} 소계 ${formatPrice(floor.subtotal)}`
      )
    )
  lines.push(
    "",
    `공급가액 ${formatPrice(estimate.subtotal)}`,
    estimate.includeVat
      ? `부가세 (10%) ${formatPrice(estimate.vat)}`
      : "부가세 별도",
    `합계 ${formatPrice(estimate.total)}`
  )
  return lines.join("\n")
}

export function specificationCsv(spec: Specification) {
  const { overview } = spec
  const rows: (string | number)[][] = [
    ["시방서", overview.name],
    ["기준", "현재 프로젝트의 도면과 배치 데이터"],
    [],
    ["개요", "값"],
    [
      "연면적(㎡)",
      overview.area === null ? "계산 안 함" : fixed(overview.area),
    ],
    [
      "연면적(평)",
      overview.areaPyeong === null ? "계산 안 함" : fixed(overview.areaPyeong),
    ],
    ["벽 높이(m)", fixed(overview.wallHeight)],
    [
      "외곽 크기(m)",
      `${fixed(overview.bounds.width)} × ${fixed(overview.bounds.depth)}`,
    ],
    ["방", overview.roomCount],
    ["문", overview.doorCount],
    ["창", overview.windowCount],
    ["가구", overview.furnitureCount],
    ...(spec.floors.length
      ? [
          [],
          ["층", "바닥 높이(m)", "층 높이(m)", "넓이(㎡)", "방", "가구"],
          ...spec.floors.map((floor) => [
            floor.name,
            fixed(floor.elevation),
            fixed(floor.height),
            floor.area === null ? "계산 안 함" : fixed(floor.area),
            floor.roomCount,
            floor.furnitureCount,
          ]),
        ]
      : []),
    [],
    ["방", "넓이(㎡)", "넓이(평)", "둘레(m)", "문", "창", "가구"],
    ...spec.rooms.map((room) => [
      room.name,
      fixed(room.area),
      fixed(room.areaPyeong),
      fixed(room.perimeter),
      room.doors,
      room.windows,
      room.furniture.length,
    ]),
    [],
    ["구분", "위치", "벽", "폭(m)", "하단(m)", "상단(m)"],
    ...spec.openings.map((opening) => [
      opening.typeLabel,
      opening.rooms.join(" · ") || "-",
      opening.side,
      fixed(opening.width),
      fixed(opening.bottom),
      fixed(opening.top),
    ]),
    [],
    ["방", "품목", "가로(m)", "깊이(m)", "회전(°)"],
    ...[
      ...spec.rooms.map((room) => ({ name: room.name, items: room.furniture })),
      { name: "방 밖", items: spec.outsideFurniture },
    ].flatMap((group) =>
      group.items.map((item) => [
        group.name,
        item.name,
        fixed(item.width),
        fixed(item.depth),
        item.rotation,
      ])
    ),
    [],
    ["카탈로그 ID", "품목", "종류", "가로(m)", "깊이(m)", "수량"],
    ...spec.furnitureSchedule.map((row) => [
      row.catalogId,
      row.name,
      row.category,
      fixed(row.width),
      fixed(row.depth),
      row.count,
    ]),
  ]
  return toCsv(rows)
}

export function specificationText(spec: Specification) {
  const { overview } = spec
  const lines = [
    `${overview.name} 시방서`,
    `연면적 ${areaText(overview.area, overview.areaPyeong)} · 벽 높이 ${fixed(overview.wallHeight)} m`,
    `방 ${overview.roomCount}곳 · 문 ${overview.doorCount}개 · 창 ${overview.windowCount}개 · 가구 ${overview.furnitureCount}개`,
  ]
  if (spec.rooms.length) lines.push("", "[방]")
  for (const room of spec.rooms) {
    lines.push(
      `${room.name} ${fixed(room.area)}㎡ (${fixed(room.areaPyeong)}평) · 둘레 ${fixed(room.perimeter)} m · 문 ${room.doors} · 창 ${room.windows}`
    )
    for (const item of room.furniture)
      lines.push(
        `  - ${item.name} ${fixed(item.width)} × ${fixed(item.depth)} m · ${item.rotation}°`
      )
  }
  if (spec.furnitureSchedule.length) lines.push("", "[가구 목록]")
  for (const row of spec.furnitureSchedule)
    lines.push(`${row.name} (${row.catalogId}) × ${row.count}`)
  return lines.join("\n")
}
