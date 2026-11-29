import { request } from "@/lib/http-client"
import { getProject, isServerMode } from "../project-api"

/** Recheck the current session before listing or opening a locally stored server shot. */
export async function galleryProjects(
  current: string
): Promise<Set<string> | null> {
  if (!isServerMode) return null
  try {
    const projects = await request<{ id: string }[]>({ url: "/projects" })
    if (
      !Array.isArray(projects) ||
      !projects.every((project) => project && typeof project.id === "string")
    )
      throw new Error("프로젝트 목록을 읽지 못했어요.")
    return new Set(projects.map((project) => project.id))
  } catch {
    try {
      const project = await getProject(current)
      if (project.id === current) return new Set([current])
    } catch {
      /* An inaccessible project must stay hidden. */
    }
    return new Set()
  }
}
