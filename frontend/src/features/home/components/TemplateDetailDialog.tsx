import { useState, type FormEvent } from "react"
import { ActionButton, ContentDialog } from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"

import { Dialog, DialogForm, DialogHeader } from "@/components/kokoro/Dialog"
import { TagList } from "@/components/kokoro/TagList"
import { ToolbarChoice } from "@/components/kokoro/ToolbarChoice"
import { Type } from "@/components/kokoro/Type"
import { formatPrice } from "@/features/studio/format"
import { furniturePrice } from "@/features/studio/house-navigation"
import { projectNameError } from "@/features/studio/input-limits"
import { squareMetersPerPyeong } from "@/features/studio/room-builder"
import { TemplateRenderPreview } from "@/features/render/TemplateRenderPreview"
import { PlanThumbnail } from "../PlanThumbnail"
import { templateBudget } from "../templates"
import type { DesignTemplate } from "../types"
import { ProjectNameField } from "./ProjectNameField"
import { templateProjectInput, useStartProject } from "./use-start-project"

export function TemplateDetailDialog({
  template,
  onClose,
}: {
  template: DesignTemplate | undefined
  onClose: () => void
}) {
  return (
    <Dialog
      open={Boolean(template)}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="large"
      className="home-dialog template-detail"
    >
      {template && <TemplateDetail key={template.id} template={template} />}
    </Dialog>
  )
}

function TemplateDetail({ template }: { template: DesignTemplate }) {
  const [name, setName] = useState(template.title)
  const [media, setMedia] = useState<"plan" | "render">("plan")
  const { busy, start } = useStartProject()
  const error = projectNameError(name)
  const squareMeters = Math.round(template.areaPyeong * squareMetersPerPyeong)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (error) return
    void start(
      templateProjectInput(template, name.trim(), {
        kind: "template",
        templateId: template.id,
        label: template.title,
      })
    )
  }

  return (
    <DialogForm onSubmit={submit}>
      <DialogHeader
        title={template.title}
        description={template.summary}
        closable
      />
      <ContentDialog.Body className="template-detail-body">
        <div className="template-detail-media">
          <ToolbarChoice
            aria-label="미리보기 종류"
            size="xsmall"
            items={[
              { value: "plan", label: "평면" },
              { value: "render", label: "3D 조감도" },
            ]}
            value={media}
            onValueChange={setMedia}
          />
          <div className="template-detail-plan">
            {media === "plan" ? (
              <PlanThumbnail
                room={template.room}
                furniture={template.furniture}
                title={`${template.title} 평면`}
              />
            ) : (
              <TemplateRenderPreview template={template} />
            )}
          </div>
        </div>
        <div className="template-detail-info">
          <dl className="home-facts">
            <div>
              <Type variant="caption" as="dt">
                공간
              </Type>
              <Type variant="label" as="dd">
                {template.space} · {template.propertyType}
              </Type>
            </div>
            <div>
              <Type variant="caption" as="dt">
                면적
              </Type>
              <Type variant="label" as="dd" numeric>
                {template.areaPyeong}평 · 약 {squareMeters}㎡
              </Type>
            </div>
            <div>
              <Type variant="caption" as="dt">
                방
              </Type>
              <Type variant="label" as="dd">
                {template.roomCount}
              </Type>
            </div>
          </dl>
          <TagList
            label="태그"
            tags={[...template.styles, ...template.households]}
          />
          <section aria-labelledby="template-furniture-heading">
            <Type variant="heading" as="h3" id="template-furniture-heading">
              들어 있는 가구 {template.furniture.length}개
            </Type>
            <ul className="template-furniture">
              {template.furniture.map((item) => (
                <li key={item.id}>
                  <Type variant="label" as="span">
                    {item.name}
                  </Type>
                  <Type variant="caption" as="span" numeric>
                    {formatPrice(furniturePrice(item))}
                  </Type>
                </li>
              ))}
            </ul>
            <p className="template-furniture-total">
              <Type variant="label" as="span">
                예시 가격 합계
              </Type>
              <Type variant="title" as="span" numeric>
                {formatPrice(templateBudget(template))}
              </Type>
            </p>
          </section>
          <Callout
            tone="informative"
            description="적용하면 새 프로젝트로 만들어요. 기존 프로젝트는 바뀌지 않아요. 가격은 카탈로그의 예시 가격이에요."
          />
          <ProjectNameField value={name} onChange={setName} />
        </div>
      </ContentDialog.Body>
      <ContentDialog.Footer>
        <ActionButton
          type="submit"
          variant="brandSolid"
          size="medium"
          disabled={busy || Boolean(error)}
          loading={busy}
        >
          이 템플릿으로 새 프로젝트 만들기
        </ActionButton>
      </ContentDialog.Footer>
    </DialogForm>
  )
}
