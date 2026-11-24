import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useMemo } from "react"

import { navigate } from "@/lib/hash-route"
import {
  recordActivity,
  type ActivityKind,
} from "@/features/activity/activity-log"
import { withDirectionParticle } from "@/features/studio/format"
import { readLocalProject } from "@/features/studio/local-project-store"
import { isServerMode } from "@/features/studio/project-api"
import { projectKeys } from "@/features/studio/project-queries"

import {
  createFolder,
  createWorkspaceProject,
  deleteFolder,
  deleteProjectPermanently,
  duplicateProject,
  emptyTrash,
  importProjectFile,
  listWorkspace,
  markProjectOpened,
  moveProjectToFolder,
  readWorkspaceProject,
  renameFolder,
  renameProject,
  restoreProject,
  setProjectBookmarked,
  trashProject,
  type Workspace,
} from "./workspace-store"

export const workspaceKeys = {
  all: ["workspace"] as const,
}

export function useWorkspace() {
  return useQuery({
    queryKey: workspaceKeys.all,
    queryFn: listWorkspace,
  })
}

export async function downloadProjectJson(projectId: string) {
  const project = await readWorkspaceProject(projectId)
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(project, null, 2)], { type: "application/json" })
  )
  const link = document.createElement("a")
  link.href = url
  link.download = `${project.name || "kokoro-project"}.json`
  link.click()
  URL.revokeObjectURL(url)
}

export function openProject(projectId: string, approved = false) {
  navigate({ name: "project", projectId }, { approved })
}

export function useWorkspaceActions() {
  const queryClient = useQueryClient()
  return useMemo(() => {
    function wrap<Args extends unknown[], Result>(
      action: (...args: Args) => Promise<Result>
    ) {
      return async (...args: Args) => {
        try {
          return await action(...args)
        } finally {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
            queryClient.invalidateQueries({ queryKey: projectKeys.all }),
          ])
        }
      }
    }
    function nameOf(projectId: string) {
      return (
        queryClient
          .getQueryData<Workspace>(workspaceKeys.all)
          ?.projects.find((project) => project.id === projectId)?.name ??
        (isServerMode ? undefined : readLocalProject(projectId).project?.name)
      )
    }
    function logged<Args extends [string, ...unknown[]], Result>(
      action: (...args: Args) => Promise<Result>,
      kind: ActivityKind,
      message: (name: string) => string
    ) {
      return async (...args: Args) => {
        const before = nameOf(args[0])
        const result = await action(...args)
        const renamedTo =
          kind === "rename" && typeof args[1] === "string"
            ? args[1].trim()
            : null
        const name = renamedTo || before || "이름 없는"
        recordActivity({
          kind,
          projectId: args[0],
          projectName: name,
          message: message(name),
        })
        return result
      }
    }
    function loggedCreate<
      Args extends unknown[],
      Result extends { id: string; name: string },
    >(
      action: (...args: Args) => Promise<Result>,
      kind: ActivityKind,
      message: (name: string) => string
    ) {
      return async (...args: Args) => {
        const created = await action(...args)
        recordActivity({
          kind,
          projectId: created.id,
          projectName: created.name,
          message: message(created.name),
        })
        return created
      }
    }
    return {
      createProject: wrap(
        loggedCreate(
          createWorkspaceProject,
          "create",
          (name) => `‘${name}’ 프로젝트를 만들었어요.`
        )
      ),
      createAndOpen: wrap(
        loggedCreate(
          async (
            input: Parameters<typeof createWorkspaceProject>[0],
            open: (projectId: string) => void = openProject
          ) => {
            const created = await createWorkspaceProject(input)
            open(created.id)
            return created
          },
          "create",
          (name) => `‘${name}’ 프로젝트를 만들었어요.`
        )
      ),
      renameProject: wrap(
        logged(
          renameProject,
          "rename",
          (name) =>
            `프로젝트 이름을 ‘${name}’${withDirectionParticle(name).slice(name.length)} 바꿨어요.`
        )
      ),
      duplicateProject: wrap(
        loggedCreate(
          duplicateProject,
          "duplicate",
          (name) => `‘${name}’ 프로젝트를 만들었어요.`
        )
      ),
      setBookmarked: wrap(setProjectBookmarked),
      moveToFolder: wrap(moveProjectToFolder),
      trashProject: wrap(
        logged(
          trashProject,
          "trash",
          (name) => `‘${name}’ 프로젝트를 휴지통으로 옮겼어요.`
        )
      ),
      restoreProject: wrap(
        logged(
          restoreProject,
          "restore",
          (name) => `‘${name}’ 프로젝트를 복구했어요.`
        )
      ),
      deletePermanently: wrap(
        logged(
          deleteProjectPermanently,
          "delete",
          (name) => `‘${name}’ 프로젝트를 영구 삭제했어요.`
        )
      ),
      emptyTrash: wrap(async (projectIds: readonly string[]) => {
        const { deleted, failed } = await emptyTrash(projectIds)
        if (deleted)
          recordActivity({
            kind: "delete",
            message: `휴지통의 프로젝트 ${deleted}개를 영구 삭제했어요.`,
          })
        if (failed)
          throw new Error(
            `${failed}개 프로젝트를 지우지 못했어요.${deleted ? ` ${deleted}개는 지웠어요.` : ""} 다시 시도해 주세요.`
          )
        return deleted
      }),
      createFolder: wrap(createFolder),
      renameFolder: wrap(renameFolder),
      deleteFolder: wrap(deleteFolder),
      importFile: wrap(
        loggedCreate(
          importProjectFile,
          "import",
          (name) => `‘${name}’ 프로젝트를 파일에서 가져왔어요.`
        )
      ),
      markOpened: wrap(markProjectOpened),
      exportProject: downloadProjectJson,
      openProject,
    }
  }, [queryClient])
}

export type WorkspaceActions = ReturnType<typeof useWorkspaceActions>
