import type { ReactNode } from "react"

import { Type } from "./Type"

export function PageHeader({
  title,
  titleId,
  description,
  meta,
  actions,
}: {
  title: ReactNode
  titleId?: string
  description?: ReactNode
  meta?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        <Type variant="display" as="h1" id={titleId}>
          {title}
        </Type>
        {description && (
          <Type variant="description" as="p">
            {description}
          </Type>
        )}
        {meta && (
          <Type variant="caption" as="p" numeric aria-live="polite">
            {meta}
          </Type>
        )}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  )
}
