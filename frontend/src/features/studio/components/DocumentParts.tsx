import type { ReactNode } from "react"
import { ActionButton } from "@seed-design/react"
import { Snackbar, useSnackbarAdapter } from "seed-design/ui/snackbar"

import { Type } from "@/components/kokoro/Type"
import {
  downloadFile,
  formatDocumentDate,
} from "@/features/studio/document-export"

export function DocumentActions({
  label,
  csvFileName,
  csv,
  text,
  children,
}: {
  label: string
  csvFileName: string
  csv: () => string
  text: () => string
  children?: ReactNode
}) {
  const snackbar = useSnackbarAdapter()
  const notify = (message: string, variant: "default" | "critical") =>
    snackbar.create({
      render: () => <Snackbar variant={variant} message={message} />,
    })

  async function copy() {
    try {
      await navigator.clipboard.writeText(text())
      notify(`${label} 요약을 복사했어요`, "default")
    } catch {
      notify(
        "복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.",
        "critical"
      )
    }
  }

  return (
    <div className="doc-actions" role="toolbar" aria-label={`${label} 도구`}>
      {children}
      <div className="doc-actions-buttons">
        <ActionButton
          variant="neutralWeak"
          size="small"
          onClick={() => window.print()}
        >
          인쇄 · PDF 저장
        </ActionButton>
        <ActionButton
          variant="neutralWeak"
          size="small"
          onClick={() =>
            downloadFile(csvFileName, csv(), "text/csv;charset=utf-8")
          }
        >
          CSV 내보내기
        </ActionButton>
        <ActionButton variant="neutralWeak" size="small" onClick={copy}>
          텍스트 복사
        </ActionButton>
      </div>
    </div>
  )
}

export function DocumentHeader({
  titleId,
  title,
  projectName,
  generatedAt,
  children,
}: {
  titleId: string
  title: string
  projectName: string
  generatedAt: string
  children?: ReactNode
}) {
  return (
    <header className="doc-header">
      <div className="doc-title">
        <Type variant="display" as="h1" id={titleId}>
          {title}
        </Type>
        <Type variant="title" as="p">
          {projectName}
        </Type>
      </div>
      <dl className="doc-meta">
        <div>
          <Type variant="caption" as="dt">
            작성일
          </Type>
          <Type variant="label" as="dd" numeric>
            {formatDocumentDate(generatedAt)}
          </Type>
        </div>
        {children}
      </dl>
    </header>
  )
}

export function NumericCell({ children }: { children: ReactNode }) {
  return (
    <td className="doc-num">
      <Type variant="label" numeric>
        {children}
      </Type>
    </td>
  )
}
