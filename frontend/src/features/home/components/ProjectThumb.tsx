import { useProjectCover } from "@/features/render/useProjectCover"

import { PlanThumbnail } from "../PlanThumbnail"
import type { ProjectSummary } from "../types"

export function ProjectThumb({ project }: { project: ProjectSummary }) {
  const cover = useProjectCover(project.id)
  if (cover)
    return (
      <img
        className="project-cover"
        src={cover}
        alt={`${project.name} 대표 이미지`}
      />
    )
  return <PlanThumbnail room={project.room} furniture={project.furniture} />
}
