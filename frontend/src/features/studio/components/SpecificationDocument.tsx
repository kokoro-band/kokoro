import type { ReactNode } from "react"

import { Type } from "@/components/kokoro/Type"
import {
  documentFileName,
  fixed,
  specificationCsv,
  specificationText,
} from "@/features/studio/document-export"
import { buildSpecification } from "@/features/studio/specification"
import type { Project } from "@/features/studio/types"

import { DocumentActions, DocumentHeader, NumericCell } from "./DocumentParts"

function DocTable({
  caption,
  columns,
  numericFrom,
  empty,
  children,
}: {
  caption: string
  columns: string[]
  numericFrom: number
  empty: string
  children: ReactNode[]
}) {
  return (
    <table className="doc-table">
      <caption>
        <Type variant="heading">{caption}</Type>
      </caption>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th
              key={column}
              scope="col"
              className={index >= numericFrom ? "doc-num" : undefined}
            >
              <Type variant="caption">{column}</Type>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {children.length ? (
          children
        ) : (
          <tr>
            <td colSpan={columns.length}>
              <Type variant="description">{empty}</Type>
            </td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

function RowHeader({ children }: { children: ReactNode }) {
  return (
    <th scope="row">
      <Type variant="label">{children}</Type>
    </th>
  )
}

function TextCell({ children }: { children: ReactNode }) {
  return (
    <td>
      <Type variant="caption">{children}</Type>
    </td>
  )
}

function size(width: number | null, depth: number | null) {
  return width === null || depth === null
    ? "-"
    : `${fixed(width)} × ${fixed(depth)} m`
}

export function SpecificationDocument({
  project,
  now,
}: {
  project: Project
  now?: Date
}) {
  const spec = buildSpecification(project)
  const { overview } = spec
  const placed = [
    ...spec.rooms.map((room) => ({ name: room.name, items: room.furniture })),
    { name: "방 밖", items: spec.outsideFurniture },
  ].flatMap((group) => group.items.map((item) => ({ room: group.name, item })))

  return (
    <article className="doc" aria-labelledby="specification-title">
      <DocumentActions
        label="시방서"
        csvFileName={documentFileName(project.name, "시방서", "csv")}
        csv={() => specificationCsv(spec)}
        text={() => specificationText(spec)}
      />

      <div className="doc-sheet">
        <DocumentHeader
          titleId="specification-title"
          title="시방서"
          projectName={project.name}
          generatedAt={(now ?? new Date()).toISOString()}
        />

        <Type variant="description" as="p" role="note" className="doc-note">
          현재 도면과 배치 데이터로 만든 참고용 시방서예요. 자재와 시공 방법은
          아직 담지 않아요.
        </Type>

        <dl className="doc-overview">
          {[
            [
              "연면적",
              overview.area === null || overview.areaPyeong === null
                ? "계산 안 함"
                : `${fixed(overview.area)}㎡ · ${fixed(overview.areaPyeong)}평`,
            ],
            ["벽 높이", `${fixed(overview.wallHeight)} m`],
            [
              "외곽 크기",
              `${fixed(overview.bounds.width)} × ${fixed(overview.bounds.depth)} m`,
            ],
            [
              "구성",
              `방 ${overview.roomCount}곳 · 문 ${overview.doorCount}개 · 창 ${overview.windowCount}개`,
            ],
            ["가구", `${overview.furnitureCount}개`],
          ].map(([term, value]) => (
            <div key={term}>
              <Type variant="caption" as="dt">
                {term}
              </Type>
              <Type variant="label" as="dd" numeric>
                {value}
              </Type>
            </div>
          ))}
        </dl>

        {spec.floors.length > 0 && (
          <DocTable
            caption="층별 구성"
            columns={["층", "바닥 높이", "층 높이", "넓이", "방", "가구"]}
            numericFrom={1}
            empty=""
          >
            {spec.floors.map((floor) => (
              <tr key={floor.id}>
                <RowHeader>{floor.name}</RowHeader>
                <NumericCell>
                  {Math.round(floor.elevation * 1000)} mm
                </NumericCell>
                <NumericCell>{Math.round(floor.height * 1000)} mm</NumericCell>
                <NumericCell>
                  {floor.area === null
                    ? "계산 안 함"
                    : `${fixed(floor.area)}㎡`}
                </NumericCell>
                <NumericCell>{floor.roomCount}곳</NumericCell>
                <NumericCell>{floor.furnitureCount}개</NumericCell>
              </tr>
            ))}
          </DocTable>
        )}

        <DocTable
          caption="방별 면적과 개구부"
          columns={["방", "넓이", "평", "둘레", "문", "창", "가구"]}
          numericFrom={1}
          empty="아직 나눈 방이 없어요. 구조에서 방을 나누면 여기에 적혀요."
        >
          {spec.rooms.map((room) => (
            <tr key={room.index}>
              <RowHeader>{room.name}</RowHeader>
              <NumericCell>{fixed(room.area)}㎡</NumericCell>
              <NumericCell>{fixed(room.areaPyeong)}평</NumericCell>
              <NumericCell>{fixed(room.perimeter)} m</NumericCell>
              <NumericCell>{room.doors}</NumericCell>
              <NumericCell>{room.windows}</NumericCell>
              <NumericCell>{room.furniture.length}</NumericCell>
            </tr>
          ))}
        </DocTable>

        <DocTable
          caption="문과 창"
          columns={["구분", "위치", "벽", "폭", "하단", "상단"]}
          numericFrom={3}
          empty="아직 놓은 문과 창이 없어요."
        >
          {spec.openings.map((opening) => (
            <tr key={opening.id}>
              <RowHeader>{opening.typeLabel}</RowHeader>
              <TextCell>{opening.rooms.join(" · ") || "-"}</TextCell>
              <TextCell>{opening.side}</TextCell>
              <NumericCell>{fixed(opening.width)} m</NumericCell>
              <NumericCell>{fixed(opening.bottom)} m</NumericCell>
              <NumericCell>{fixed(opening.top)} m</NumericCell>
            </tr>
          ))}
        </DocTable>

        <DocTable
          caption="방별 가구 배치"
          columns={["품목", "방", "크기", "회전"]}
          numericFrom={2}
          empty="아직 놓은 가구가 없어요."
        >
          {placed.map(({ room, item }) => (
            <tr key={item.id}>
              <RowHeader>{item.name}</RowHeader>
              <TextCell>{room}</TextCell>
              <NumericCell>{size(item.width, item.depth)}</NumericCell>
              <NumericCell>{item.rotation}°</NumericCell>
            </tr>
          ))}
        </DocTable>

        <DocTable
          caption="가구 목록"
          columns={["품목", "카탈로그 ID", "종류", "크기", "수량"]}
          numericFrom={3}
          empty="아직 놓은 가구가 없어요."
        >
          {spec.furnitureSchedule.map((row) => (
            <tr key={row.catalogId}>
              <RowHeader>{row.name}</RowHeader>
              <TextCell>{row.catalogId}</TextCell>
              <TextCell>{row.category}</TextCell>
              <NumericCell>{size(row.width, row.depth)}</NumericCell>
              <NumericCell>{row.count}개</NumericCell>
            </tr>
          ))}
        </DocTable>
      </div>
    </article>
  )
}
