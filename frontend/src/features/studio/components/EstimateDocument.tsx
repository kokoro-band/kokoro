// Registers the chosen room finishes as estimate lines.
import "../finish-estimate"
import {
  IconCheckmarkFatFill,
  IconReceiptLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Checkbox, Icon } from "@seed-design/react"
import { ResultSection } from "seed-design/ui/result-section"

import { Type } from "@/components/kokoro/Type"
import {
  documentFileName,
  estimateCsv,
  estimateText,
  priceDisclaimer,
} from "@/features/studio/document-export"
import { buildEstimate, estimateSectionId } from "@/features/studio/estimate"
import { formatPrice } from "@/features/studio/format"
import type { Project } from "@/features/studio/types"

import { DocumentActions, DocumentHeader, NumericCell } from "./DocumentParts"

const columns = ["품목", "규격", "수량", "단가", "금액"]

function sectionRoomIndex(sectionId: string, roomCount: number) {
  for (let index = 0; index < roomCount; index++)
    if (estimateSectionId(index) === sectionId) return index
  return null
}

export function EstimateDocument({
  project,
  includeVat,
  onIncludeVatChange,
  onEnterRoom,
  onStartArranging,
  onOpenStructure,
  now,
}: {
  project: Project
  includeVat: boolean
  onIncludeVatChange: (value: boolean) => void
  onEnterRoom?: (index: number) => void
  onStartArranging?: () => void
  onOpenStructure?: () => void
  now?: Date
}) {
  const estimate = buildEstimate(project, { includeVat, now })
  const roomCount = project.room?.rooms?.length ?? 0
  const furnitureLines = estimate.sections.flatMap((section) =>
    section.lines.filter((line) => line.kind === "furniture")
  )
  const furnitureCount = furnitureLines.reduce(
    (sum, line) => sum + line.quantity,
    0
  )
  const furnishedRooms = estimate.sections.filter(
    (section) =>
      section.id.startsWith("room-") &&
      section.lines.some((line) => line.kind === "furniture")
  ).length

  if (estimate.sections.length === 0 && (onStartArranging || onOpenStructure))
    return (
      <div className="view-empty">
        <ResultSection
          asset={
            <span className="result-asset">
              <Icon svg={<IconReceiptLine />} size="x8" />
            </span>
          }
          title="아직 놓은 가구가 없어요"
          description="방에 가구를 놓거나 마감재를 고르면 방별 항목과 예시 가격이 견적서에 모여요."
          primaryActionProps={
            roomCount && onStartArranging
              ? { children: "가구 놓으러 가기", onClick: onStartArranging }
              : { children: "구조부터 잡기", onClick: onOpenStructure }
          }
        />
      </div>
    )

  const roomIndexOf = (section: (typeof estimate.sections)[number]) =>
    sectionRoomIndex(section.id, roomCount)
  const renderSection = (section: (typeof estimate.sections)[number]) => (
    <tbody key={section.id}>
      <tr className="doc-group">
        <th scope="rowgroup" colSpan={columns.length}>
          <span className="doc-group-title">
            <Type variant="heading">{section.title}</Type>
            {onEnterRoom && roomIndexOf(section) !== null && (
              <ActionButton
                variant="neutralWeak"
                size="xsmall"
                className="doc-screen-only"
                onClick={() => {
                  const index = roomIndexOf(section)
                  if (index !== null) onEnterRoom(index)
                }}
              >
                이 방 배치하기
              </ActionButton>
            )}
          </span>
        </th>
      </tr>
      {section.lines.map((line) => (
        <tr key={line.id}>
          <th scope="row">
            <Type variant="label">{line.name}</Type>
          </th>
          <td>
            <Type variant="caption" numeric>
              {line.spec}
            </Type>
          </td>
          <NumericCell>
            {line.unit === "㎡" ? line.quantity.toFixed(2) : line.quantity}
            {line.unit}
          </NumericCell>
          <NumericCell>{formatPrice(line.unitPrice)}</NumericCell>
          <NumericCell>{formatPrice(line.amount)}</NumericCell>
        </tr>
      ))}
      <tr className="doc-subtotal">
        <th scope="row" colSpan={columns.length - 1}>
          <Type variant="caption">{section.title} 소계</Type>
        </th>
        <NumericCell>{formatPrice(section.subtotal)}</NumericCell>
      </tr>
    </tbody>
  )

  return (
    <article className="doc" aria-labelledby="estimate-title">
      <DocumentActions
        label="견적서"
        csvFileName={documentFileName(project.name, "견적서", "csv")}
        csv={() => estimateCsv(project.name, estimate)}
        text={() => estimateText(project.name, estimate)}
      >
        <Checkbox.Root
          size="medium"
          checked={includeVat}
          onCheckedChange={(checked) => onIncludeVatChange(checked)}
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control size="medium" tone="brand">
            <Checkbox.Indicator checked={<IconCheckmarkFatFill />} />
          </Checkbox.Control>
          <Checkbox.Label>부가세 포함</Checkbox.Label>
        </Checkbox.Root>
      </DocumentActions>

      <div className="doc-sheet">
        <DocumentHeader
          titleId="estimate-title"
          title="견적서"
          projectName={project.name}
          generatedAt={estimate.generatedAt}
        >
          <div>
            <Type variant="caption" as="dt">
              구성
            </Type>
            <Type variant="label" as="dd" numeric>
              가구 {furnitureCount}개 · 가구를 놓은 방 {furnishedRooms}곳
            </Type>
          </div>
          <div>
            <Type variant="caption" as="dt">
              가격 기준
            </Type>
            <Type variant="label" as="dd">
              예시 가격
            </Type>
          </div>
          <div>
            <Type variant="caption" as="dt">
              합계
            </Type>
            <Type variant="label" as="dd" numeric>
              {formatPrice(estimate.total)}
            </Type>
          </div>
        </DocumentHeader>

        <Type variant="description" as="p" role="note" className="doc-note">
          {priceDisclaimer}
        </Type>

        <table className="doc-table">
          <caption className="sr-only">방별 견적 항목</caption>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th
                  key={column}
                  scope="col"
                  className={index >= 2 ? "doc-num" : undefined}
                >
                  <Type variant="caption">{column}</Type>
                </th>
              ))}
            </tr>
          </thead>
          {estimate.sections.length === 0 && (
            <tbody>
              <tr>
                <td colSpan={columns.length}>
                  <Type variant="description">
                    아직 견적에 넣을 항목이 없어요. 방에 가구를 놓으면 여기에
                    모여요.
                  </Type>
                </td>
              </tr>
            </tbody>
          )}
          {estimate.floors.length === 0
            ? estimate.sections.map(renderSection)
            : estimate.floors.map((floor) => [
                ...estimate.sections
                  .filter((section) => section.floorId === floor.id)
                  .map(renderSection),
                <tbody key={`${floor.id}:subtotal`}>
                  <tr className="doc-subtotal doc-floor-subtotal">
                    <th scope="row" colSpan={columns.length - 1}>
                      <Type variant="label">{floor.name} 소계</Type>
                    </th>
                    <NumericCell>{formatPrice(floor.subtotal)}</NumericCell>
                  </tr>
                </tbody>,
              ])}
          <tfoot>
            <tr>
              <th scope="row" colSpan={columns.length - 1}>
                <Type variant="label">공급가액</Type>
              </th>
              <NumericCell>{formatPrice(estimate.subtotal)}</NumericCell>
            </tr>
            <tr>
              <th scope="row" colSpan={columns.length - 1}>
                <Type variant="label">
                  {estimate.includeVat ? "부가세 (10%)" : "부가세 별도"}
                </Type>
              </th>
              <NumericCell>
                {estimate.includeVat ? formatPrice(estimate.vat) : "계산 안 함"}
              </NumericCell>
            </tr>
            <tr className="doc-total">
              <th scope="row" colSpan={columns.length - 1}>
                <Type variant="heading">합계</Type>
              </th>
              <td className="doc-num">
                <Type variant="title" numeric>
                  {formatPrice(estimate.total)}
                </Type>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </article>
  )
}
