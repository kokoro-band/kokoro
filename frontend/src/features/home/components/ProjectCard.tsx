import { useId } from "react"
import {
  IconCheckmarkFatFill,
  IconStarFill,
  IconStarLine,
} from "@karrotmarket/react-monochrome-icon"
import {
  ActionButton,
  Badge,
  Checkbox,
  Icon,
  VisuallyHidden,
} from "@seed-design/react"

import { Type } from "@/components/kokoro/Type"
import { formatPrice } from "@/features/studio/format"
import { routeHref } from "@/lib/hash-route"

import type { ProjectSummary } from "../types"
import { ProjectThumb } from "./ProjectThumb"
import { ProjectActionsMenu } from "./ProjectActionsMenu"
import { areaText, originLabel, statsLine } from "./project-labels"
import { useWorkspaceFeedback } from "./use-workspace-feedback"
import { formatCalendarDate, formatRelativeTime } from "./relative-time"

export function ProjectCard({
  project,
  view,
  selectable = false,
  selected = false,
  onSelectedChange,
}: {
  project: ProjectSummary
  view: "grid" | "list"
  selectable?: boolean
  selected?: boolean
  onSelectedChange?: (selected: boolean) => void
}) {
  const nameId = useId()
  const { actions, attempt } = useWorkspaceFeedback()
  const trashed = project.meta.trashedAt !== null
  const origin = originLabel(project.meta.origin)
  const bookmarked = project.meta.bookmarked
  const edited = formatRelativeTime(project.updatedAt)
  const when = trashed
    ? `휴지통으로 옮긴 날 ${formatCalendarDate(project.meta.trashedAt ?? "")}`
    : `수정 ${edited}`

  const name =
    trashed || selectable ? (
      project.name
    ) : (
      <a
        className="project-card-link"
        href={routeHref({ name: "project", projectId: project.id })}
      >
        {project.name}
      </a>
    )

  const controls = (
    <div className="project-card-controls">
      {!trashed && (
        <ActionButton
          variant="ghost"
          size="small"
          layout="iconOnly"
          className="project-card-control"
          aria-pressed={bookmarked}
          aria-label={bookmarked ? "즐겨찾기에서 빼기" : "즐겨찾기에 추가"}
          aria-describedby={nameId}
          data-bookmarked={bookmarked || undefined}
          onClick={() =>
            void attempt(() => actions.setBookmarked(project.id, !bookmarked))
          }
        >
          <Icon svg={bookmarked ? <IconStarFill /> : <IconStarLine />} />
        </ActionButton>
      )}
      <ProjectActionsMenu project={project} />
    </div>
  )

  const checkbox = selectable && (
    <Checkbox.Root
      className="project-card-select"
      size="medium"
      checked={selected}
      onCheckedChange={(checked) => onSelectedChange?.(checked)}
    >
      <Checkbox.HiddenInput aria-label={`${project.name} 선택`} />
      <Checkbox.Control size="medium" tone="brand">
        <Checkbox.Indicator checked={<IconCheckmarkFatFill />} />
      </Checkbox.Control>
    </Checkbox.Root>
  )

  const badge = origin && (
    <Badge
      tone="neutral"
      variant="weak"
      size="medium"
      className="project-origin"
    >
      {origin}
    </Badge>
  )

  if (view === "list")
    return (
      <article
        className="project-row"
        data-view="list"
        aria-labelledby={nameId}
        data-selected={selected || undefined}
        data-trashed={trashed || undefined}
      >
        {checkbox}
        <div className="project-row-thumb" aria-hidden="true">
          <ProjectThumb project={project} />
        </div>
        <div className="project-row-name">
          <Type
            variant="label"
            as="h3"
            id={nameId}
            className="project-card-name"
          >
            {name}
          </Type>
          <Type variant="caption" as="p" className="project-row-summary">
            {statsLine(project)} · {when}
          </Type>
          {badge}
        </div>
        <Type variant="caption" as="p" className="project-row-cell" numeric>
          <VisuallyHidden>면적 </VisuallyHidden>
          {areaText(project)}
        </Type>
        <Type variant="caption" as="p" className="project-row-cell" numeric>
          공간 {project.stats.roomCount}개
        </Type>
        <Type variant="caption" as="p" className="project-row-cell" numeric>
          가구 {project.stats.furnitureCount}개
        </Type>
        <Type variant="caption" as="p" className="project-row-cell" numeric>
          <VisuallyHidden>예시 비용 </VisuallyHidden>
          {formatPrice(project.stats.estimatedCost)}
        </Type>
        <Type variant="caption" as="p" className="project-row-cell">
          <VisuallyHidden>만든 날 </VisuallyHidden>
          {formatCalendarDate(project.meta.createdAt)}
        </Type>
        <Type variant="caption" as="p" className="project-row-cell">
          {trashed ? (
            <>
              <VisuallyHidden>휴지통으로 옮긴 날 </VisuallyHidden>
              {formatCalendarDate(project.meta.trashedAt ?? "")}
            </>
          ) : (
            <>
              <VisuallyHidden>수정 </VisuallyHidden>
              {edited}
            </>
          )}
        </Type>
        {controls}
      </article>
    )

  return (
    <article
      className="project-card"
      data-view="grid"
      aria-labelledby={nameId}
      data-selected={selected || undefined}
      data-trashed={trashed || undefined}
    >
      <div className="project-card-thumb" aria-hidden="true">
        <ProjectThumb project={project} />
      </div>
      <div className="project-card-body">
        <Type variant="label" as="h3" id={nameId} className="project-card-name">
          {name}
        </Type>
        <Type variant="caption" as="p" numeric>
          {statsLine(project)}
        </Type>
        <Type variant="caption" as="p">
          {when}
        </Type>
        {badge}
      </div>
      {checkbox}
      {controls}
    </article>
  )
}
