import { useState, type FormEvent } from "react"
import { ActionButton, Chip, ContentDialog } from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import { TextField, TextFieldTextarea } from "seed-design/ui/text-field"

import { Dialog, DialogHeader } from "@/components/kokoro/Dialog"
import { TagList } from "@/components/kokoro/TagList"
import { Type } from "@/components/kokoro/Type"
import { PlanThumbnail } from "../PlanThumbnail"
import { planTypeRoom } from "../plan-types"
import { parseStartPrompt, recommendStart } from "../start-prompt"
import { TemplateApplyItem } from "./TemplateCard"
import { templateProjectInput, useStartProject } from "./use-start-project"

const examples = [
  "24평 신혼부부 모던 거실",
  "원룸 오피스텔 미니멀",
  "아이가 있는 집 34평 내추럴",
  "혼자 쓰는 서재 빈티지",
]

const maxPromptLength = 200
const maxLabelLength = 80

function signalLabels(parsed: ReturnType<typeof parseStartPrompt>) {
  return [
    parsed.areaLabel,
    parsed.roomCount ? `방 ${parsed.roomCount}` : null,
    parsed.propertyType,
    ...parsed.households,
    ...parsed.styles,
    parsed.space,
  ].filter((entry) => entry !== null)
}

export function AiStartDialog({
  open,
  onClose,
  onStartPlan,
}: {
  open: boolean
  onClose: () => void
  onStartPlan: (planTypeId: string) => void
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      size="large"
      className="home-dialog ai-start"
    >
      {open && <AiStartBody onStartPlan={onStartPlan} />}
    </Dialog>
  )
}

function AiStartBody({
  onStartPlan,
}: {
  onStartPlan: (planTypeId: string) => void
}) {
  const [prompt, setPrompt] = useState("")
  const [submitted, setSubmitted] = useState<string | null>(null)
  const { busy, start } = useStartProject()

  const parsed = submitted === null ? null : parseStartPrompt(submitted)
  const result = parsed && recommendStart(parsed)
  const signals = parsed ? signalLabels(parsed) : []
  const planType = result?.planType ?? null

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!prompt.trim()) return
    setSubmitted(prompt.trim())
  }

  return (
    <>
      <DialogHeader
        title="한 문장으로 시작하기"
        description="고른 평면이나 템플릿으로 새 프로젝트를 만들어요. 기존 프로젝트는 바뀌지 않아요."
        closable
      />
      <ContentDialog.Body className="ai-start-body">
        <Callout
          tone="informative"
          description="규칙 기반 추천이에요. 입력한 단어로 평면과 템플릿을 골라요."
        />
        <form className="ai-start-form" onSubmit={submit}>
          <TextField
            label="원하는 집을 한 문장으로 알려 주세요"
            size="medium"
            value={prompt}
            onValueChange={({ value }) => setPrompt(value)}
            maxGraphemeCount={maxPromptLength}
          >
            <TextFieldTextarea
              name="start-prompt"
              maxLength={maxPromptLength * 2}
              placeholder="예: 24평 신혼부부 모던 거실"
            />
          </TextField>
          <div
            className="ai-start-examples"
            aria-label="입력 예시"
            role="group"
          >
            {examples.map((text) => (
              <Chip.Root
                key={text}
                type="button"
                variant="outlineWeak"
                size="small"
                onClick={() => setPrompt(text)}
              >
                <Chip.Label>{text}</Chip.Label>
              </Chip.Root>
            ))}
          </div>
          <ActionButton
            type="submit"
            variant="brandSolid"
            size="medium"
            disabled={!prompt.trim()}
          >
            추천 받기
          </ActionButton>
        </form>
        {result && (
          <section
            className="ai-start-result"
            aria-labelledby="ai-start-result-heading"
            aria-live="polite"
          >
            <Type variant="heading" as="h2" id="ai-start-result-heading">
              추천 결과
            </Type>
            {signals.length ? (
              <TagList label="알아들은 조건" tags={signals} tone="brand" />
            ) : (
              <Type variant="description" as="p">
                알아들은 조건이 없어요. 평수나 가족형태, 스타일을 넣어 보세요.
              </Type>
            )}
            <ul className="ai-start-explanation">
              {result.explanation.map((line) => (
                <li key={line}>
                  <Type variant="body">{line}</Type>
                </li>
              ))}
            </ul>
            {planType && (
              <div className="ai-start-plan">
                <span className="template-apply-thumb">
                  <PlanThumbnail
                    room={planTypeRoom(planType, {
                      variant: "expanded",
                      mirrorX: false,
                      mirrorZ: false,
                    })}
                    furniture={[]}
                    title={`${planType.name} 평면`}
                  />
                </span>
                <span className="template-apply-text">
                  <Type variant="caption" as="span">
                    추천 평면 유형
                  </Type>
                  <Type variant="label" as="span">
                    {planType.name}
                  </Type>
                  <Type variant="caption" as="span">
                    방 {planType.roomCount} · 욕실 {planType.bathroomCount}개 ·
                    전용 {planType.exclusiveSquareMeters}㎡
                  </Type>
                </span>
                <ActionButton
                  type="button"
                  variant="neutralWeak"
                  size="small"
                  onClick={() => onStartPlan(planType.id)}
                >
                  이 평면으로 시작
                </ActionButton>
              </div>
            )}
            {result.templates.length > 0 && (
              <>
                <Type variant="heading" as="h3">
                  추천 템플릿
                </Type>
                <ul className="template-apply-list">
                  {result.templates.slice(0, 3).map((template) => (
                    <TemplateApplyItem
                      key={template.id}
                      template={template}
                      busy={busy}
                      onApply={() =>
                        void start(
                          templateProjectInput(template, template.title, {
                            kind: "ai",
                            label: (submitted ?? "").slice(0, maxLabelLength),
                          })
                        )
                      }
                    />
                  ))}
                </ul>
              </>
            )}
          </section>
        )}
      </ContentDialog.Body>
    </>
  )
}
