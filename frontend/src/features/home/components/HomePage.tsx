import { useRef, useState } from "react"
import {
  IconHouseLine,
  IconPencilLine,
  IconPicture2StackedLine,
  IconTextAlignleftLine,
} from "@karrotmarket/react-monochrome-icon"
import { ActionButton, Skeleton } from "@seed-design/react"
import { ResultSection } from "seed-design/ui/result-section"

import { FileInput } from "@/components/kokoro/FileInput"
import { PageHeader } from "@/components/kokoro/PageHeader"
import { Type } from "@/components/kokoro/Type"
import { NewProjectDialog } from "@/features/studio/components/NewProjectDialog"
import { sampleProject } from "@/features/studio/data"
import { formatPrice } from "@/features/studio/format"
import { navigate, routeHref, type Route } from "@/lib/hash-route"
import { PlanThumbnail } from "../PlanThumbnail"
import { designTemplates, searchTemplates } from "../templates"
import { emptyTemplateFilters, type ProjectSummary } from "../types"
import { openProject, useWorkspace } from "../workspace-queries"
import { AiStartDialog } from "./AiStartDialog"
import { NewProjectChooser, StartOption } from "./NewProjectChooser"
import { PlanTypePicker } from "./PlanTypePicker"
import { ProjectCard } from "./ProjectCard"
import { TemplateCard } from "./TemplateCard"
import { SpaceTabs } from "./TemplateFilterPanel"
import { type SpaceFilter } from "./template-browse"
import { useStartProject } from "./use-start-project"
import { useDisplayName } from "@/features/settings/preferences"

const recentLimit = 6
const recommendedLimit = 8

function lastActivity(project: ProjectSummary) {
  return Math.max(
    Date.parse(project.updatedAt) || 0,
    Date.parse(project.meta.openedAt ?? "") || 0
  )
}

export function HomePage({
  route,
}: {
  route: Extract<Route, { name: "home" }>
}) {
  const [planPreset, setPlanPreset] = useState<string>()
  const displayName = useDisplayName()
  const close = () => navigate({ name: "home" }, { replace: true })

  return (
    <div className="home-page">
      <PageHeader
        title={
          displayName
            ? `${displayName}님, 어떤 공간을 꾸며 볼까요?`
            : "어떤 공간을 꾸며 볼까요?"
        }
        description="평면을 고르거나 도면을 올려 방을 만들고, 가구를 놓은 결과를 2D와 3D와 VR에서 같이 확인해요."
      />
      <WorkspaceSections />
      <StartSection />
      <RecommendedTemplates />
      <NewProjectChooser open={route.create === "chooser"} onClose={close} />
      <PlanTypePicker
        open={route.create === "plan"}
        initialPlanTypeId={planPreset}
        onClose={close}
      />
      <AiStartDialog
        open={route.create === "ai"}
        onClose={close}
        onStartPlan={(planTypeId) => {
          setPlanPreset(planTypeId)
          navigate({ name: "home", create: "plan" }, { replace: true })
        }}
      />
    </div>
  )
}

function WorkspaceSections() {
  const workspace = useWorkspace()
  const { busy, start } = useStartProject()

  if (workspace.isPending)
    return (
      <section className="home-section" aria-labelledby="resume-heading">
        <Type variant="title" as="h2" id="resume-heading">
          이어서 작업하기
        </Type>
        <div className="resume-card" aria-busy="true">
          <Skeleton radius="16" className="resume-thumb" height="x16" />
          <div className="resume-skeleton-lines">
            <Skeleton radius="8" width="40%" height="x5" />
            <Skeleton radius="8" width="70%" height="x4" />
          </div>
        </div>
      </section>
    )

  if (workspace.isError)
    return (
      <section className="home-section" aria-labelledby="resume-heading">
        <Type variant="title" as="h2" id="resume-heading">
          이어서 작업하기
        </Type>
        <ResultSection
          className="empty-state"
          size="medium"
          title="프로젝트 목록을 불러오지 못했어요"
          description={
            workspace.error instanceof Error
              ? workspace.error.message
              : "잠시 뒤 다시 시도해 주세요."
          }
          primaryActionProps={{
            children: "다시 시도",
            onClick: () => void workspace.refetch(),
          }}
        />
      </section>
    )

  const active = workspace.data.projects.filter(
    (project) => !project.meta.trashedAt
  )
  const latest = active.toSorted((a, b) => lastActivity(b) - lastActivity(a))[0]
  const recent = active
    .filter((project) => project.id !== latest?.id)
    .toSorted((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, recentLimit)

  return (
    <>
      <section className="home-section" aria-labelledby="resume-heading">
        <Type variant="title" as="h2" id="resume-heading">
          이어서 작업하기
        </Type>
        {latest ? (
          <ResumeCard project={latest} />
        ) : (
          <div className="resume-card resume-empty">
            <div className="resume-text">
              <Type variant="heading" as="p">
                예제 집부터 둘러보세요
              </Type>
              <Type variant="description" as="p">
                가구까지 놓인 10칸짜리 집을 3D와 VR로 바로 열어 볼 수 있어요.
                예제 집도 내 프로젝트로 따로 저장돼요.
              </Type>
            </div>
            <div className="resume-actions">
              <ActionButton
                type="button"
                variant="brandSolid"
                size="medium"
                disabled={busy}
                loading={busy}
                onClick={() =>
                  void start({
                    name: "예제 집",
                    room: structuredClone(sampleProject.room),
                    furniture: structuredClone(sampleProject.furniture),
                    origin: { kind: "sample" },
                  })
                }
              >
                예제 집 열어보기
              </ActionButton>
              <ActionButton asChild variant="neutralWeak" size="medium">
                <a href={routeHref({ name: "home", create: "chooser" })}>
                  새 프로젝트
                </a>
              </ActionButton>
            </div>
          </div>
        )}
      </section>
      {recent.length > 0 && (
        <section className="home-section" aria-labelledby="recent-heading">
          <div className="home-section-head">
            <Type variant="title" as="h2" id="recent-heading">
              최근 프로젝트
            </Type>
            <a
              className="home-text-link"
              href={routeHref({
                name: "projects",
                scope: "all",
                folderId: null,
              })}
            >
              전체 보기
            </a>
          </div>
          <ul className="recent-grid">
            {recent.map((project) => (
              <li key={project.id}>
                <ProjectCard project={project} view="grid" />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function ResumeCard({ project }: { project: ProjectSummary }) {
  const { stats } = project
  return (
    <article
      className="resume-card resume-card-open"
      aria-labelledby={`resume-${project.id}`}
      onClick={(event) => {
        if (
          !(event.target instanceof Element && event.target.closest("button"))
        )
          openProject(project.id)
      }}
    >
      <div className="resume-thumb">
        <PlanThumbnail
          room={project.room}
          furniture={project.furniture}
          title={`${project.name} 평면`}
        />
      </div>
      <div className="resume-text">
        <Type variant="heading" as="h3" id={`resume-${project.id}`}>
          {project.name}
        </Type>
        <dl className="home-facts">
          <div>
            <Type variant="caption" as="dt">
              면적
            </Type>
            <Type variant="label" as="dd" numeric>
              {stats.areaPyeong === null || stats.areaSquareMeters === null
                ? "구조 없음"
                : `${stats.areaPyeong}평 · ${stats.areaSquareMeters}㎡`}
            </Type>
          </div>
          <div>
            <Type variant="caption" as="dt">
              공간
            </Type>
            <Type variant="label" as="dd" numeric>
              공간 {stats.roomCount}개
            </Type>
          </div>
          <div>
            <Type variant="caption" as="dt">
              가구
            </Type>
            <Type variant="label" as="dd" numeric>
              가구 {stats.furnitureCount}개
            </Type>
          </div>
          <div>
            <Type variant="caption" as="dt">
              예시 가격
            </Type>
            <Type variant="label" as="dd" numeric>
              {formatPrice(stats.estimatedCost)}
            </Type>
          </div>
        </dl>
        <div className="resume-actions">
          <ActionButton
            type="button"
            variant="brandSolid"
            size="medium"
            aria-describedby={`resume-${project.id}`}
            onClick={() => openProject(project.id)}
          >
            열기
          </ActionButton>
        </div>
      </div>
    </article>
  )
}

function StartSection() {
  const { busy, start, importFile } = useStartProject()
  const [nameDialog, setNameDialog] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <section className="home-section" aria-labelledby="start-heading">
      <div className="home-section-head">
        <Type variant="title" as="h2" id="start-heading">
          새 프로젝트 시작
        </Type>
        <button
          type="button"
          className="home-text-link"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          프로젝트 가져오기
        </button>
      </div>
      <ul className="start-tiles">
        <StartOption
          icon={<IconHouseLine />}
          title="평면 유형으로 시작"
          description="아파트와 오피스텔의 대표 평면을 골라 바로 꾸며요."
          action={(props) => (
            <a href={routeHref({ name: "home", create: "plan" })} {...props} />
          )}
        />
        <StartOption
          icon={<IconPencilLine />}
          title="빈 프로젝트에서 직접 그리기"
          description="구조 화면에서 방을 직접 나누거나 도면 이미지를 올려 초안을 만들어요."
          action={(props) => (
            <button
              type="button"
              onClick={() => setNameDialog(true)}
              {...props}
            />
          )}
        />
        <StartOption
          icon={<IconPicture2StackedLine />}
          title="템플릿에서 시작"
          description="가구까지 놓인 예시 구성을 복사해 새 프로젝트로 만들어요."
          action={(props) => (
            <a
              href={routeHref({ name: "templates", templateId: null })}
              {...props}
            />
          )}
        />
        <StartOption
          icon={<IconTextAlignleftLine />}
          title="한 문장으로 시작하기"
          description="원하는 집을 한 문장으로 적으면 평면과 템플릿을 골라요."
          action={(props) => (
            <a href={routeHref({ name: "home", create: "ai" })} {...props} />
          )}
        />
      </ul>
      <FileInput
        inputRef={fileRef}
        accept="application/json,.json"
        label="가져올 프로젝트 파일"
        onFile={(file) => file && void importFile(file)}
      />
      <NewProjectDialog
        open={nameDialog}
        onOpenChange={setNameDialog}
        busy={busy}
        onSubmit={(name) =>
          start({ name: name.trim(), origin: { kind: "blank" } })
        }
      />
    </section>
  )
}

function RecommendedTemplates() {
  const [space, setSpace] = useState<SpaceFilter>("전체")
  const results = searchTemplates(designTemplates, {
    query: "",
    filters: emptyTemplateFilters,
    space,
    sort: "recommended",
  }).slice(0, recommendedLimit)

  return (
    <section className="home-section" aria-labelledby="templates-heading">
      <div className="home-section-head">
        <Type variant="title" as="h2" id="templates-heading">
          추천 템플릿
        </Type>
        <a
          className="home-text-link"
          href={routeHref({ name: "templates", templateId: null })}
        >
          템플릿 더 보기
        </a>
      </div>
      <Type variant="description" as="p">
        코코로가 고른 예시 구성이에요. 적용하면 새 프로젝트로 만들어요.
      </Type>
      <SpaceTabs value={space} onChange={setSpace} />
      {results.length ? (
        <ul className="template-grid">
          {results.map((template) => (
            <li key={template.id}>
              <TemplateCard template={template} />
            </li>
          ))}
        </ul>
      ) : (
        <Type variant="description" as="p">
          이 공간의 템플릿은 아직 준비 중이에요.
        </Type>
      )}
    </section>
  )
}
