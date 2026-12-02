import { useId, useRef, useState, type FormEvent, type ReactNode } from "react"
import {
  IconArrowUpBracketDownLine,
  IconChevronRightLine,
  IconHouseLine,
  IconPencilLine,
  IconTextAlignleftLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, ContentDialog, Icon } from "@seed-design/react"

import { FileInput } from "@/components/kokoro/FileInput"
import { Dialog, DialogHeader } from "@/components/kokoro/Dialog"
import { Type } from "@/components/kokoro/Type"
import { projectNameError } from "@/features/studio/input-limits"
import { routeHref } from "@/lib/hash-route"
import { designTemplates, searchTemplates } from "../templates"
import { emptyTemplateFilters } from "../types"
import { TemplateApplyItem } from "./TemplateCard"
import { ProjectNameField } from "./ProjectNameField"
import { templateProjectInput, useStartProject } from "./use-start-project"

const featuredTemplates = searchTemplates(designTemplates, {
  query: "",
  filters: emptyTemplateFilters,
  space: "전체",
  sort: "recommended",
}).slice(0, 3)

export function StartOption({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action: (props: {
    className: string
    "aria-describedby": string
    children: ReactNode
  }) => ReactNode
}) {
  const descriptionId = useId()
  return (
    <li className="start-option">
      <span className="start-option-icon" aria-hidden="true">
        <Icon svg={icon} size="x5" />
      </span>
      <span className="start-option-text">
        {action({
          className: "start-option-action",
          "aria-describedby": descriptionId,
          children: (
            <Type variant="label" as="span">
              {title}
            </Type>
          ),
        })}
        <Type variant="caption" as="span" id={descriptionId}>
          {description}
        </Type>
      </span>
      <Icon svg={<IconChevronRightLine />} size="x4" />
    </li>
  )
}

export function NewProjectChooser({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="large"
      className="home-dialog new-project-chooser"
    >
      {open && <ChooserBody />}
    </Dialog>
  )
}

function ChooserBody() {
  const { busy, start, importFile } = useStartProject()
  const [blankOpen, setBlankOpen] = useState(false)
  const [name, setName] = useState("새 프로젝트")
  const fileRef = useRef<HTMLInputElement>(null)
  const error = projectNameError(name)

  function createBlank(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (error) return
    void start({ name: name.trim(), origin: { kind: "blank" } })
  }

  return (
    <>
      <DialogHeader
        title="새 프로젝트 시작하기"
        description="어떤 방법으로 시작해도 새 프로젝트를 하나 만들어요. 기존 프로젝트는 바뀌지 않아요."
        closable
      />
      <ContentDialog.Body className="new-project-chooser-body">
        <ul className="start-option-list">
          <StartOption
            icon={<IconHouseLine />}
            title="평면 유형으로 시작"
            description="아파트와 오피스텔의 대표 평면을 골라 바로 꾸며요."
            action={(props) => (
              <a
                href={routeHref({ name: "home", create: "plan" })}
                {...props}
              />
            )}
          />
          <StartOption
            icon={<IconPencilLine />}
            title="빈 프로젝트에서 직접 그리기"
            description="구조 화면에서 방을 직접 나누거나 도면 이미지를 올려 초안을 만들어요."
            action={(props) => (
              <button
                type="button"
                aria-expanded={blankOpen}
                onClick={() => setBlankOpen((value) => !value)}
                {...props}
              />
            )}
          />
          {blankOpen && (
            <li className="start-option-form">
              <form onSubmit={createBlank}>
                <ProjectNameField value={name} onChange={setName} autoFocus />
                <ActionButton
                  type="submit"
                  variant="brandSolid"
                  size="medium"
                  disabled={busy || Boolean(error)}
                  loading={busy}
                >
                  만들기
                </ActionButton>
              </form>
            </li>
          )}
          <StartOption
            icon={<IconTextAlignleftLine />}
            title="한 문장으로 시작하기"
            description="원하는 집을 한 문장으로 적으면 평면과 템플릿을 골라 드려요."
            action={(props) => (
              <a href={routeHref({ name: "home", create: "ai" })} {...props} />
            )}
          />
          <StartOption
            icon={<IconArrowUpBracketDownLine />}
            title="프로젝트 가져오기"
            description="코코로에서 내보낸 JSON 파일을 새 프로젝트로 불러와요."
            action={(props) => (
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                {...props}
              />
            )}
          />
        </ul>
        <FileInput
          inputRef={fileRef}
          accept="application/json,.json"
          label="가져올 프로젝트 파일"
          onFile={(file) => file && void importFile(file)}
        />
        <section
          className="chooser-templates"
          aria-labelledby="chooser-templates-heading"
        >
          <div className="home-section-head">
            <Type variant="heading" as="h2" id="chooser-templates-heading">
              템플릿으로 시작
            </Type>
            <a
              className="home-text-link"
              href={routeHref({ name: "templates", templateId: null })}
            >
              템플릿 더 찾아보기
            </a>
          </div>
          <ul className="template-apply-list">
            {featuredTemplates.map((template) => (
              <TemplateApplyItem
                key={template.id}
                template={template}
                busy={busy}
                onApply={() =>
                  void start(
                    templateProjectInput(template, template.title, {
                      kind: "template",
                      templateId: template.id,
                      label: template.title,
                    })
                  )
                }
              />
            ))}
          </ul>
        </section>
      </ContentDialog.Body>
    </>
  )
}
