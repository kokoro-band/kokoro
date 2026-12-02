import { ActionButton } from "@seed-design/react"

import { TagList } from "@/components/kokoro/TagList"
import { Type } from "@/components/kokoro/Type"
import { formatPrice } from "@/features/studio/format"
import { routeHref } from "@/lib/hash-route"
import { PlanThumbnail } from "../PlanThumbnail"
import { templateBudget } from "../templates"
import type { DesignTemplate } from "../types"
import { templateFacts } from "./template-browse"

export function TemplateCard({ template }: { template: DesignTemplate }) {
  return (
    <article className="template-card">
      <a
        className="template-card-link"
        href={routeHref({ name: "templates", templateId: template.id })}
      >
        <span className="template-card-thumb">
          <PlanThumbnail
            room={template.room}
            furniture={template.furniture}
            title={`${template.title} 평면`}
          />
          <Type
            variant="label"
            as="span"
            className="template-card-preview"
            color="fg.neutralInverted"
            aria-hidden="true"
          >
            미리보기
          </Type>
        </span>
        <span className="template-card-body">
          <Type variant="heading" as="h3" className="template-card-title">
            {template.title}
          </Type>
          <Type variant="caption" as="span">
            {templateFacts(template)}
          </Type>
          <Type variant="label" as="span" numeric>
            예시 가격 {formatPrice(templateBudget(template))}
          </Type>
          <TagList label="스타일" tags={template.styles} />
        </span>
      </a>
    </article>
  )
}

export function TemplateApplyItem({
  template,
  busy,
  onApply,
}: {
  template: DesignTemplate
  busy: boolean
  onApply: () => void
}) {
  return (
    <li className="template-apply-item">
      <span className="template-apply-thumb">
        <PlanThumbnail
          room={template.room}
          furniture={template.furniture}
          title={`${template.title} 평면`}
        />
      </span>
      <span className="template-apply-text">
        <Type variant="label" as="h3">
          {template.title}
        </Type>
        <Type variant="caption" as="span">
          {templateFacts(template)} · 가구 {template.furniture.length}개
        </Type>
      </span>
      <ActionButton
        type="button"
        variant="neutralWeak"
        size="small"
        disabled={busy}
        onClick={onApply}
        aria-label={`${template.title} 템플릿 적용하기`}
      >
        적용하기
      </ActionButton>
    </li>
  )
}
