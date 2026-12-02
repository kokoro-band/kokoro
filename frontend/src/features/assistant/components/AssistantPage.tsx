import { useState, type FormEvent } from "react"
import { ActionButton, Chip, ScrollFog } from "@seed-design/react"
import { Callout } from "seed-design/ui/callout"
import {
  TabsContent,
  TabsList,
  TabsRoot,
  TabsTrigger,
} from "seed-design/ui/tabs"
import {
  TextField,
  TextFieldInput,
  TextFieldTextarea,
} from "seed-design/ui/text-field"

import { ChoiceChips } from "@/components/kokoro/ChoiceChips"
import { PageHeader } from "@/components/kokoro/PageHeader"
import { TagList } from "@/components/kokoro/TagList"
import { SelectField } from "@/components/kokoro/SelectField"
import { Type } from "@/components/kokoro/Type"
import { PlanThumbnail } from "@/features/home/PlanThumbnail"
import { planTypeRoom } from "@/features/home/plan-types"
import { templateToProject } from "@/features/home/templates"
import {
  households,
  interiorStyles,
  templateSpaces,
  type DesignTemplate,
  type PlanType,
} from "@/features/home/types"
import { useStartProject } from "@/features/home/components/use-start-project"
import { useWorkspace } from "@/features/home/workspace-queries"
import { formatPrice } from "@/features/studio/format"
import { chatInputError, maxChatLength } from "@/features/studio/input-limits"
import { isServerMode } from "@/features/studio/project-api"
import type { RoomModel } from "@/features/studio/types"
import { navigate, type AssistantTab } from "@/lib/hash-route"
import {
  budgetRanges,
  emptyBrief,
  recommendFromBrief,
  type Brief,
  type BriefRecommendation,
} from "../brief"
import { writeAssistantDraft } from "../draft"

const maxLabelLength = 80
const maxNoteLength = 200

const budgetOptions = budgetRanges.map((range) => ({
  value: range.id,
  label: range.label,
}))

export function AssistantPage({ tab }: { tab: AssistantTab }) {
  return (
    <div className="home-page assistant-page">
      <PageHeader
        title="추천 도우미"
        description="조건을 고르면 템플릿과 평면과 마감재와 예산 범위를 추천해요. 입력한 내용은 외부 AI 서비스로 보내지 않아요."
      />
      <TabsRoot
        value={tab}
        size="medium"
        triggerLayout="hug"
        className="assistant-tabs"
        onValueChange={(value) =>
          navigate({
            name: "assistant",
            tab: value === "expert" ? "expert" : "general",
          })
        }
      >
        <TabsList aria-label="도우미 종류">
          <TabsTrigger value="general">일반</TabsTrigger>
          <TabsTrigger value="expert">전문가</TabsTrigger>
        </TabsList>
        <TabsContent value="general" className="assistant-panel">
          {tab === "general" && <GeneralTab />}
        </TabsContent>
        <TabsContent value="expert" className="assistant-panel">
          {tab === "expert" && <ExpertTab />}
        </TabsContent>
      </TabsRoot>
    </div>
  )
}

function withPalette(room: RoomModel, palette: BriefRecommendation["palette"]) {
  return {
    ...room,
    rooms: room.rooms.map((entry) => ({
      ...entry,
      floorFinish: palette.floor.id,
      wallFinish: palette.wall.id,
    })),
  }
}

function GeneralTab() {
  const [brief, setBrief] = useState<Brief>(emptyBrief)
  const [area, setArea] = useState("")
  const { busy, start } = useStartProject()

  const areaValue = Number(area)
  const areaError =
    area.trim() &&
    !(Number.isFinite(areaValue) && areaValue > 0 && areaValue <= 200)
      ? "평수는 1에서 200 사이 숫자로 입력해 주세요."
      : null
  const result = recommendFromBrief({
    ...brief,
    areaPyeong: area.trim() && !areaError ? areaValue : null,
  })

  function originLabel(prefix: string) {
    const signals = result.signals.join(" ")
    return `${prefix}${signals ? ` · ${signals}` : ""}`.slice(0, maxLabelLength)
  }

  function startTemplate(template: DesignTemplate) {
    const { room, furniture } = templateToProject(template, {
      id: template.id,
      name: template.title,
    })
    void start({
      name: template.title,
      room: withPalette(room, result.palette),
      furniture,
      origin: { kind: "ai", label: originLabel(template.title) },
    })
  }

  function startPlan(planType: PlanType) {
    void start({
      name: `${planType.name} 평면`,
      room: withPalette(
        planTypeRoom(planType, {
          variant: "expanded",
          mirrorX: false,
          mirrorZ: false,
        }),
        result.palette
      ),
      furniture: [],
      origin: { kind: "ai", label: originLabel(`${planType.code} 평면`) },
    })
  }

  return (
    <div className="assistant-general">
      <section
        className="assistant-brief"
        aria-labelledby="assistant-brief-heading"
      >
        <div className="assistant-brief-head">
          <Type variant="heading" as="h2" id="assistant-brief-heading">
            어떤 집을 꾸밀까요?
          </Type>
          <Type variant="description" as="p">
            아는 것만 골라도 돼요. 고르는 대로 추천이 바로 바뀌어요.
          </Type>
        </div>
        <ChoiceChips
          label="공간"
          options={templateSpaces}
          value={brief.space}
          onValueChange={(space) => setBrief({ ...brief, space })}
        />
        <ChoiceChips
          label="가족형태"
          options={households}
          value={brief.household}
          onValueChange={(household) => setBrief({ ...brief, household })}
        />
        <ChoiceChips
          label="스타일"
          options={interiorStyles}
          value={brief.style}
          onValueChange={(style) => setBrief({ ...brief, style })}
        />
        <ChoiceChips
          label="예산 범위"
          options={budgetOptions}
          value={brief.budget}
          onValueChange={(budget) => setBrief({ ...brief, budget })}
        />
        <div className="assistant-area">
          <TextField
            label="평수"
            description="분양 공고처럼 공급면적 기준이에요."
            size="medium"
            value={area}
            onValueChange={({ value }) => setArea(value)}
            invalid={Boolean(areaError)}
            errorMessage={areaError ?? undefined}
            suffix="평"
          >
            <TextFieldInput
              inputMode="decimal"
              name="brief-area"
              placeholder="예: 34"
            />
          </TextField>
        </div>
        <TextField
          label="더 알려 주고 싶은 점"
          size="medium"
          value={brief.note}
          onValueChange={({ value }) => setBrief({ ...brief, note: value })}
          maxGraphemeCount={maxNoteLength}
        >
          <TextFieldTextarea
            name="brief-note"
            maxLength={maxNoteLength * 2}
            placeholder="예: 신혼부부 아파트, 수납이 많았으면 좋겠어요"
          />
        </TextField>
      </section>
      <BriefResult
        result={result}
        busy={busy}
        onStartTemplate={startTemplate}
        onStartPlan={startPlan}
      />
    </div>
  )
}

function BriefResult({
  result,
  busy,
  onStartTemplate,
  onStartPlan,
}: {
  result: BriefRecommendation
  busy: boolean
  onStartTemplate: (template: DesignTemplate) => void
  onStartPlan: (planType: PlanType) => void
}) {
  const { planType, palette, budget } = result
  return (
    <section
      className="assistant-result"
      aria-labelledby="assistant-result-heading"
      aria-live="polite"
    >
      <div className="assistant-result-head">
        <Type variant="title" as="h2" id="assistant-result-heading">
          추천 결과
        </Type>
        {result.signals.length > 0 ? (
          <TagList label="알아들은 조건" tags={result.signals} tone="brand" />
        ) : (
          <Type variant="caption" as="p">
            조건을 하나 이상 고르면 예상 예산과 마감재를 알려 드려요. 그전에는
            많이 고르는 구성을 보여 드려요.
          </Type>
        )}
      </div>

      {result.signals.length > 0 && (
        <section
          className="assistant-budget"
          aria-labelledby="assistant-budget"
        >
          <Type variant="caption" as="h3" id="assistant-budget">
            예상 예산 범위
          </Type>
          <Type variant="title" as="p" numeric>
            {formatPrice(budget.low)} ~ {formatPrice(budget.high)}
          </Type>
          <dl className="assistant-figures">
            <div>
              <dt>
                <Type variant="caption">가구 예시 가격</Type>
              </dt>
              <dd>
                <Type variant="label" numeric>
                  {formatPrice(budget.furniture)}
                </Type>
              </dd>
            </div>
            <div>
              <dt>
                <Type variant="caption">마감재 예시 가격</Type>
              </dt>
              <dd>
                <Type variant="label" numeric>
                  약 {formatPrice(Math.round(budget.finish / 10000) * 10000)}
                </Type>
              </dd>
            </div>
          </dl>
          <ul className="assistant-palette" aria-label="추천 마감재">
            {[
              { role: "바닥", item: palette.floor },
              { role: "벽", item: palette.wall },
            ].map(({ role, item }) => (
              <li key={role}>
                <span
                  className="assistant-swatch"
                  style={{ background: item.color }}
                  aria-hidden="true"
                />
                <span>
                  <Type variant="label" as="span">
                    {role} · {item.name}
                  </Type>
                  <Type variant="caption" as="span" numeric>
                    {formatPrice(item.price)}/㎡ 예시
                  </Type>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="assistant-starts" className="assistant-starts">
        <Type variant="heading" as="h3" id="assistant-starts">
          이걸로 시작해 보세요
        </Type>
        <ul className="template-apply-list" aria-label="추천 템플릿">
          {result.templates.map((template) => (
            <li key={template.id} className="template-apply-item">
              <span className="template-apply-thumb">
                <PlanThumbnail
                  room={template.room}
                  furniture={template.furniture}
                  title={`${template.title} 평면`}
                />
              </span>
              <span className="template-apply-text">
                <Type variant="label" as="h4" id={`assistant-${template.id}`}>
                  {template.title}
                </Type>
                <Type variant="caption" as="span">
                  {template.space} · {template.styles.join(" · ")} · 가구{" "}
                  {template.furniture.length}개
                </Type>
              </span>
              <ActionButton
                type="button"
                variant="neutralWeak"
                size="small"
                disabled={busy}
                aria-describedby={`assistant-${template.id}`}
                onClick={() => onStartTemplate(template)}
              >
                이 템플릿으로 시작
              </ActionButton>
            </li>
          ))}
          {planType && (
            <li className="template-apply-item" aria-label="추천 평면">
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
                <Type variant="label" as="h4">
                  {planType.name} 빈 평면 · {planType.code}
                </Type>
                <Type variant="caption" as="span">
                  방 {planType.roomCount} · 욕실 {planType.bathroomCount}개 ·
                  전용 {planType.exclusiveSquareMeters}㎡ · 가구 없이 시작
                </Type>
              </span>
              <ActionButton
                type="button"
                variant="neutralWeak"
                size="small"
                disabled={busy}
                onClick={() => onStartPlan(planType)}
              >
                이 평면으로 시작
              </ActionButton>
            </li>
          )}
        </ul>
        <Type variant="caption" as="p">
          시작하면 추천 마감재를 입힌 새 프로젝트가 만들어져요. 기존 프로젝트는
          바뀌지 않아요.
        </Type>
      </section>

      <section aria-labelledby="assistant-why" className="assistant-why">
        <Type variant="heading" as="h3" id="assistant-why">
          이렇게 골랐어요
        </Type>
        <ul className="assistant-reasons">
          {result.reasons.map((reason) => (
            <li key={reason}>
              <Type variant="description">{reason}</Type>
            </li>
          ))}
        </ul>
      </section>

      <Callout
        tone="neutral"
        title="규칙 기반 추천이에요"
        description="고른 조건과 입력한 단어로 템플릿과 평면을 골라요. 예산은 코코로 예제 카탈로그의 예시 가격이에요. 실제 판매가나 시공 견적이 아니에요."
      />
    </section>
  )
}

const expertExamples = [
  "미니멀한 거실로 꾸며줘",
  "소파를 창가로 옮겨줘",
  "소파 옆에 화분을 놓아줘",
  "의자를 90도 회전해줘",
]

function ExpertTab() {
  const workspace = useWorkspace()
  const projects = (workspace.data?.projects ?? [])
    .filter((project) => !project.meta.trashedAt)
    .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  const [chosen, setChosen] = useState("")
  const [request, setRequest] = useState("")
  const { busy, start } = useStartProject()
  const projectId = projects.some((project) => project.id === chosen)
    ? chosen
    : (projects[0]?.id ?? "")
  const error = request ? chatInputError(request) : null

  function handOff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!projectId || chatInputError(request)) return
    writeAssistantDraft(projectId, request.trim())
    navigate({ name: "project", projectId })
  }

  return (
    <div className="assistant-expert">
      <section className="assistant-card" aria-labelledby="assistant-handoff">
        <Type variant="heading" as="h2" id="assistant-handoff">
          내 프로젝트에서 배치 요청하기
        </Type>
        <Type variant="description" as="p">
          요청은 여기서 바로 실행하지 않아요. 고른 프로젝트의 배치 화면을 열고
          AI 배치 입력란에 채워 둘게요. 보내면 바뀌는 내용을 확인한 뒤 적용해요.
        </Type>
        {workspace.isPending ? (
          <Type variant="caption" as="p">
            프로젝트를 불러오는 중이에요.
          </Type>
        ) : projects.length === 0 ? (
          <Type variant="body" as="p">
            아직 프로젝트가 없어요. 일반 탭에서 추천을 받아 시작하거나 아래에서
            도면 이미지로 만들어 보세요.
          </Type>
        ) : (
          <form className="assistant-handoff" onSubmit={handOff}>
            <SelectField
              label="프로젝트"
              value={projectId}
              options={projects.map((project) => ({
                value: project.id,
                label: project.name,
              }))}
              onValueChange={setChosen}
            />
            <TextField
              label="배치 요청"
              size="medium"
              value={request}
              onValueChange={({ value }) => setRequest(value)}
              invalid={Boolean(error)}
              errorMessage={error ?? undefined}
            >
              <TextFieldTextarea
                name="assistant-request"
                maxLength={maxChatLength}
                placeholder="예: 소파를 창가로 옮겨줘"
              />
            </TextField>
            <ScrollFog placement={["left", "right"]}>
              <div
                className="assistant-examples"
                role="group"
                aria-label="요청 예시"
              >
                {expertExamples.map((text) => (
                  <Chip.Root
                    key={text}
                    type="button"
                    variant="outlineWeak"
                    size="small"
                    onClick={() => setRequest(text)}
                  >
                    <Chip.Label>{text}</Chip.Label>
                  </Chip.Root>
                ))}
              </div>
            </ScrollFog>
            <div className="assistant-actions">
              <ActionButton
                type="submit"
                variant="brandSolid"
                size="medium"
                disabled={Boolean(chatInputError(request))}
              >
                배치 화면에서 이어서 요청
              </ActionButton>
            </div>
          </form>
        )}
      </section>
      <section
        className="assistant-card"
        aria-labelledby="assistant-plan-image"
      >
        <Type variant="heading" as="h2" id="assistant-plan-image">
          도면 이미지로 시작하기
        </Type>
        <Type variant="description" as="p">
          빈 프로젝트를 만들고 구조 화면을 열어요. 처음 시작 화면에서 도면
          이미지를 고르면 이미지에서 방 배치 초안을 읽어요. 초안은 직접 고칠 수
          있어요.
        </Type>
        <div className="assistant-actions">
          <ActionButton
            type="button"
            variant="neutralWeak"
            size="medium"
            disabled={busy}
            onClick={() =>
              void start({
                name: "도면에서 시작한 집",
                origin: { kind: "blank" },
              })
            }
          >
            도면 이미지로 프로젝트 만들기
          </ActionButton>
        </div>
      </section>
      <section className="assistant-card" aria-labelledby="assistant-engines">
        <Type variant="heading" as="h2" id="assistant-engines">
          요청을 읽는 방법
        </Type>
        <Type variant="description" as="p">
          지금은 {isServerMode ? "서버 저장 모드" : "로컬 데모"}예요. 배치
          화면의 AI 배치에서 고를 수 있어요.
        </Type>
        <dl className="assistant-engines">
          <div>
            <dt>
              <Type variant="label">규칙 기반</Type>
            </dt>
            <dd>
              <Type variant="description">
                항상 쓸 수 있어요. 정해진 가구 이름과 위치 표현을 규칙으로
                읽어요. AI 모델이 아니에요.
              </Type>
            </dd>
          </div>
          <div data-available={String(!isServerMode)}>
            <dt>
              <Type variant="label">이 기기 AI (WebGPU)</Type>
            </dt>
            <dd>
              <Type variant="description">
                로컬 데모에서 WebGPU를 지원하는 브라우저라면 공개 모델 Qwen3
                0.6B를 이 기기에서 실행해요. 처음 쓸 때 약 570MB를 내려받아요.
              </Type>
            </dd>
          </div>
          <div data-available={String(isServerMode)}>
            <dt>
              <Type variant="label">Ollama</Type>
            </dt>
            <dd>
              <Type variant="description">
                서버 저장 모드에서 이 PC에 설치한 Ollama가 요청을 읽고 서버가
                제안을 검증해요.
              </Type>
            </dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
